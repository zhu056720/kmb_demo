import { useEffect, useState, type ChangeEvent } from 'react'
import {
  clearBgTheme,
  compressImageToDataUrl,
  getBgTheme,
  saveBgTheme,
  subscribeBgTheme,
} from '../services/bgThemeStorage'
import styles from './BgSettingWidget.module.css'

export function BgSettingWidget() {
  const [open, setOpen] = useState(false)
  const [cfg, setCfg] = useState(getBgTheme)

  useEffect(() => subscribeBgTheme(setCfg), [])

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const dataUrl = await compressImageToDataUrl(file)
    saveBgTheme({ dataUrl })
    e.target.value = ''
  }

  return (
    <div className={styles.wrapper}>
      <button
        type="button"
        className={styles.triggerBtn}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        🎨 背景
      </button>

      {open && (
        <div className={styles.popover}>
          <label className={styles.uploadLabel}>
            📁 上傳卡片背景圖
            <input
              type="file"
              accept="image/*"
              className={styles.fileInput}
              onChange={handleFileChange}
            />
          </label>

          {cfg.dataUrl && (
            <>
              <div className={styles.sliderRow}>
                <label>遮罩深淺 ({Math.round(cfg.overlayAlpha * 100)}%)</label>
                <input
                  type="range"
                  min="0"
                  max="0.85"
                  step="0.05"
                  value={cfg.overlayAlpha}
                  onChange={(e) => saveBgTheme({ overlayAlpha: Number(e.target.value) })}
                />
              </div>

              <button
                type="button"
                className={styles.clearBtn}
                onClick={() => clearBgTheme()}
              >
                恢復預設無背景
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
