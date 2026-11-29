import { useEffect, useMemo, useState } from 'react'
import { useCurrentTrack, useFullscreenPlayer, useNativeLyrics, type AddonApi } from '@pulsesync/addon-sdk'
import { chordLanes, chordWordOffset, matchChords, parseChart, type ChartLine } from './song'
import { autoChart, onChartChange, readChart } from './provider'

const modalSelector = '[data-test-id="FULLSCREEN_PLAYER_MODAL"]'
const key = (value: string) => value.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, '')
const letter = /[\p{L}\p{N}]/u

function findRows(root: Element, lyrics: readonly { text: string }[]): Map<string, Element[]> {
  const wanted = new Set(lyrics.map(line => key(line.text)).filter(Boolean))
  const rows = new Map<string, Element[]>()
  const modal = root.getBoundingClientRect()
  const lyricsLeft = modal.left + modal.width * 0.46
  for (const element of root.querySelectorAll('div,span,p,li')) {
    if (element.closest('.pc-native-controls')) continue
    const value = key(element.textContent ?? '')
    if (!wanted.has(value) || !element.getClientRects().length) continue
    if (element.parentElement !== root && key(element.parentElement?.textContent ?? '') === value) continue
    const textRange = document.createRange()
    textRange.selectNodeContents(element)
    const textBox = textRange.getBoundingClientRect()
    if (!textBox.width || textBox.left + textBox.width / 2 < lyricsLeft) continue
    const group = rows.get(value) ?? []
    group.push(element)
    rows.set(value, group)
  }
  return rows
}

function characterRange(row: Element, chartText: string, offset: number): Range | null {
  const target = key(chartText.slice(0, offset)).length
  const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
  let count = 0
  let node: Node | null
  while ((node = walker.nextNode())) {
    const value = node.textContent ?? ''
    for (let index = 0; index < value.length; index++) {
      if (!letter.test(value[index])) continue
      if (count++ < target) continue
      const range = document.createRange()
      range.setStart(node, index)
      range.setEnd(node, index + 1)
      return range
    }
  }
  return null
}

type Decoration = { row: HTMLElement; layer: HTMLElement; position: string; paddingTop: string; overflow: string }

function decorateRows(root: Element, lyrics: readonly { text: string }[], chart: ChartLine[]): Decoration[] {
  const rows = findRows(root, lyrics)
  const matches = matchChords(chart, lyrics)
  const decorations: Decoration[] = []
  for (let index = 0; index < matches.length; index++) {
    const line = matches[index]
    if (!line) continue
    const row = rows.get(key(lyrics[index].text))?.shift() as HTMLElement | undefined
    if (!row) continue
    const ranges = line.chords.map(chord => characterRange(row, line.text, chordWordOffset(line.text, chord.offset)))
    if (!ranges.some(Boolean)) continue
    const previous = { row, position: row.style.position, paddingTop: row.style.paddingTop, overflow: row.style.overflow }
    const computed = getComputedStyle(row)
    if (computed.position === 'static') row.style.position = 'relative'
    row.style.paddingTop = `${(parseFloat(computed.paddingTop) || 0) + 34}px`
    row.style.overflow = 'visible'
    const layer = document.createElement('span')
    layer.className = 'pc-native-chords'
    layer.setAttribute('data-pc-native-chords', '')
    const rowRect = row.getBoundingClientRect()
    const labels: HTMLSpanElement[] = []
    for (const chord of line.chords) {
      const range = ranges.shift()
      if (!range) continue
      const label = document.createElement('span')
      label.className = 'pc-native-chord'
      label.textContent = chord.name
      label.style.left = `${Math.max(0, Math.round(range.getBoundingClientRect().left - rowRect.left))}px`
      layer.append(label)
      labels.push(label)
    }
    row.append(layer)
    const placement = chordLanes(labels.map(label => ({ left: parseFloat(label.style.left), width: label.getBoundingClientRect().width })))
    labels.forEach((label, at) => { label.style.top = `${placement.rows[at] * 34}px` })
    if (placement.count > 1) {
      const extra = (placement.count - 1) * 34
      row.style.paddingTop = `${(parseFloat(computed.paddingTop) || 0) + 34 + extra}px`
      layer.style.height = `${34 + extra}px`
    }
    decorations.push({ ...previous, layer })
  }
  return decorations
}

function clearDecorations(decorations: Decoration[]) {
  for (const { row, layer, position, paddingTop, overflow } of decorations) {
    layer.remove()
    row.style.position = position
    row.style.paddingTop = paddingTop
    row.style.overflow = overflow
  }
}

export function NativeLyricsChords({ api }: { api: AddonApi }) {
  const player = useFullscreenPlayer()
  const lyrics = useNativeLyrics()
  const track = useCurrentTrack()
  const trackId = track?.id == null ? '' : String(track.id)
  const artist = track?.artists?.[0]?.name ?? ''
  const title = track?.title ?? ''
  const visible = player?.isOpen && player.mode === 'lyrics'
  const [enabled, setEnabled] = useState(false)
  const [chart, setChart] = useState<{ trackId: string; text: string }>({ trackId: '', text: '' })
  const [status, setStatus] = useState('')
  const chartText = chart.trackId === trackId ? chart.text : ''
  const parsed = useMemo(() => parseChart(chartText), [chartText])

  useEffect(() => { setStatus('') }, [trackId])

  useEffect(() => {
    let cancelled = false
    void api.storage.get<boolean>('nativeEnabled').then(value => {
      if (!cancelled) setEnabled(value === true)
    }).catch(() => undefined)
    return () => { cancelled = true }
  }, [api])

  useEffect(() => {
    if (!trackId) return
    let cancelled = false
    const refresh = () => {
      void readChart(api, trackId).then(saved => {
        if (!cancelled) setChart({ trackId, text: saved.text })
      }).catch(() => undefined)
    }
    refresh()
    const unsubscribe = onChartChange(changedId => { if (changedId === trackId) refresh() })
    return () => { cancelled = true; unsubscribe() }
  }, [api, trackId])

  useEffect(() => {
    if (!visible || !enabled || !trackId || !artist || !title || chartText) return
    const controller = new AbortController()
    setStatus('Ищу подбор…')
    void autoChart(api, trackId, artist, title, controller.signal).then(result => {
      if (controller.signal.aborted) return
      setChart({ trackId, text: result.chart.text })
      setStatus(result.chart.text ? '' : 'Подбор не найден')
    }).catch(error => {
      if (!controller.signal.aborted) setStatus(error instanceof Error && error.message === 'Точный подбор не найден' ? 'Подбор не найден' : 'Не удалось загрузить подбор')
    })
    return () => controller.abort()
  }, [api, visible, enabled, trackId, artist, title, chartText])

  useEffect(() => {
    const root = document.querySelector(modalSelector)
    if (!root) return
    root.querySelectorAll('[data-pc-native-chords]').forEach(element => element.remove())
    root.querySelectorAll('.pc-native-row').forEach(element => element.classList.remove('pc-native-row'))
    if (!visible || !enabled || !chartText || !lyrics?.lines.length || lyrics.trackId !== trackId) return
    let decorations: Decoration[] = []
    let frame = 0
    const refresh = () => {
      frame = 0
      observer.disconnect()
      clearDecorations(decorations)
      decorations = decorateRows(root, lyrics.lines, parsed)
      observer.observe(root, { childList: true, subtree: true })
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(refresh) }
    const observer = new MutationObserver(schedule)
    refresh()
    window.addEventListener('resize', schedule)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', schedule)
      cancelAnimationFrame(frame)
      clearDecorations(decorations)
    }
  }, [visible, enabled, chartText, lyrics?.revision, lyrics?.trackId, parsed, trackId])

  if (!visible) return null
  return <div className="pc-native-controls">
    <button type="button" className={'pc-native-toggle' + (enabled ? ' pc-native-on' : '')}
      aria-pressed={enabled} onClick={() => {
        const next = !enabled
        setEnabled(next)
        setStatus('')
        void api.storage.set('nativeEnabled', next)
      }}>{enabled ? 'Аккорды ✓' : 'Добавить аккорды'}</button>
    {enabled && status && <span className="pc-native-status" role="status">{status}</span>}
  </div>
}
