const STORAGE_KEY = 'kmb_split_bg_theme_v1'
const CHANGE_EVENT = 'kmb-bg-theme-change'

export interface BgThemeConfig {
  dataUrl: string | null
  overlayAlpha: number
}

const DEFAULT_CONFIG: BgThemeConfig = {
  dataUrl: null,
  overlayAlpha: 0.45,
}

export function getBgTheme(): BgThemeConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_CONFIG
    const parsed = JSON.parse(raw) as Partial<BgThemeConfig>
    return {
      dataUrl: typeof parsed.dataUrl === 'string' ? parsed.dataUrl : null,
      overlayAlpha: typeof parsed.overlayAlpha === 'number' ? parsed.overlayAlpha : 0.45,
    }
  } catch {
    return DEFAULT_CONFIG
  }
}

export function saveBgTheme(next: Partial<BgThemeConfig>): BgThemeConfig {
  const merged = { ...getBgTheme(), ...next }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged))
  } catch {
    // 若圖片過大超出 localStorage 配額，靜靜略過
  }
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: merged }))
  return merged
}

export function clearBgTheme(): BgThemeConfig {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {}
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: DEFAULT_CONFIG }))
  return DEFAULT_CONFIG
}

export function subscribeBgTheme(cb: (cfg: BgThemeConfig) => void): () => void {
  const handler = () => cb(getBgTheme())
  window.addEventListener(CHANGE_EVENT, handler)
  window.addEventListener('storage', handler)
  return () => {
    window.removeEventListener(CHANGE_EVENT, handler)
    window.removeEventListener('storage', handler)
  }
}

// 將上傳圖片等比例縮放至最大 1200px 並轉成輕量 DataURL（防止塞爆 localStorage）
export function compressImageToDataUrl(file: File, maxWidth = 1200): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('讀取圖片失敗'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('解析圖片失敗'))
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1
        const w = Math.round(img.width * scale)
        const h = Math.round(img.height * scale)

        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) return resolve(reader.result as string)

        ctx.drawImage(img, 0, 0, w, h)
        // 若係透明 PNG/SVG 保留 png，否則轉 jpeg 壓縮體積
        const mime = file.type === 'image/png' || file.type === 'image/svg+xml' ? 'image/png' : 'image/jpeg'
        resolve(canvas.toDataURL(mime, 0.82))
      }
      img.src = reader.result as string
    }
    reader.readAsDataURL(file)
  })
}
