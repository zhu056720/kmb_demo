export async function fetchStopNamesDedup(
  stopIds: string[],
  signal?: AbortSignal,
  onBatch?: (partial: Record<string, string>) => void,
): Promise<Record<string, string>> {
  const now = Date.now()

  // 1. 快路徑：只同步讀記憶體 / localStorage，絕唔 await 全港大檔下載
  let localMap: Record<string, string> | null = null

  if (
    memoryStopMap &&
    memoryStopSavedAt !== null &&
    !isCacheExpired(memoryStopSavedAt, now, STOP_MAP_CACHE_TTL_MS)
  ) {
    localMap = memoryStopMap
  } else {
    const cachedEntry = readCacheEntry<Record<string, string>>(
      STOP_MAP_CACHE_KEY,
      STOP_MAP_CACHE_TTL_MS,
    )
    if (cachedEntry && Object.keys(cachedEntry.data).length > 0) {
      memoryStopMap = cachedEntry.data
      memoryStopSavedAt = cachedEntry.savedAt
      localMap = cachedEntry.data
    }
  }

  if (localMap && Object.keys(localMap).length > 0) {
    const result: Record<string, string> = {}
    for (const id of stopIds) {
      result[id] = localMap[id] ?? id
    }
    onBatch?.(result)
    return result
  }

  // 2. 慢路徑：背景繼續偷步拉全港大檔，前景分批（每批 6 個）直查單站 API
  void fetchAllStopMapCached()

  const uniqueIds = Array.from(new Set(stopIds))
  const result: Record<string, string> = {}
  const BATCH_SIZE = 6

  for (let i = 0; i < uniqueIds.length; i += BATCH_SIZE) {
    if (signal?.aborted) break

    const chunk = uniqueIds.slice(i, i + BATCH_SIZE)
    const entries = await Promise.all(
      chunk.map(async (id) => {
        try {
          const s = await getJson<StopName>(`/v1/transport/kmb/stop/${id}`, { signal })
          return [id, s.name_tc || id] as const
        } catch {
          return [id, id] as const
        }
      }),
    )

    for (const [id, name] of entries) {
      result[id] = name
    }

    if (!signal?.aborted) {
      onBatch?.({ ...result })
    }
  }

  return result
}