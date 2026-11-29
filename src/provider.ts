import type { AddonApi } from '@pulsesync/addon-sdk'
import { findAmdmSongUrl, isAmdmSongUrl, parseAmdmPage } from './amdm'

export type SavedChart = { text: string; source: string }
const listeners = new Set<(trackId: string) => void>()
const attempted = new Set<string>()

export function onChartChange(listener: (trackId: string) => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function changed(trackId: string) {
  for (const listener of listeners) listener(trackId)
}

export async function readChart(api: AddonApi, trackId: string): Promise<SavedChart> {
  const [text, source] = await Promise.all([
    api.storage.get<string>('chart:' + trackId),
    api.storage.get<string>('source:' + trackId),
  ])
  return { text: typeof text === 'string' ? text : '', source: typeof source === 'string' ? source : '' }
}

export async function saveChart(api: AddonApi, trackId: string, text: string, source = ''): Promise<void> {
  await api.storage.set('chart:' + trackId, text)
  if (source) await api.storage.set('source:' + trackId, source)
  else await api.storage.remove('source:' + trackId)
  changed(trackId)
}

export async function importAmdm(api: AddonApi, trackId: string, url: string, signal?: AbortSignal): Promise<SavedChart> {
  if (!isAmdmSongUrl(url)) throw new Error('Нужна ссылка на песню AmDm')
  const html = await api.net.text(url, { timeoutMs: 15000, signal })
  const text = parseAmdmPage(html)
  signal?.throwIfAborted()
  await saveChart(api, trackId, text, url)
  return { text, source: url }
}

export async function searchAmdm(api: AddonApi, trackId: string, artist: string, title: string, signal?: AbortSignal): Promise<SavedChart> {
  const query = encodeURIComponent(artist + ' ' + title)
  const html = await api.net.text('https://amdm.ru/search/?q=' + query, { timeoutMs: 15000, signal })
  const url = findAmdmSongUrl(html, artist, title)
  if (!url) throw new Error('Точный подбор не найден')
  return importAmdm(api, trackId, url, signal)
}

export async function autoChart(api: AddonApi, trackId: string, artist: string, title: string, signal?: AbortSignal): Promise<{ chart: SavedChart; searched: boolean }> {
  const saved = await readChart(api, trackId)
  signal?.throwIfAborted()
  if (saved.text) return { chart: saved, searched: false }
  if (attempted.has(trackId)) return { chart: saved, searched: false }
  attempted.add(trackId)
  try {
    return { chart: await searchAmdm(api, trackId, artist, title, signal), searched: true }
  } catch (error) {
    if (signal?.aborted) attempted.delete(trackId)
    throw error
  }
}
