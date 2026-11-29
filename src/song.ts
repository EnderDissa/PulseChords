export type Chord = { offset: number; name: string }
export type ChartLine = { text: string; chords: Chord[] }
export type TimedLine = { text: string; time: number }
export type DisplayLine = ChartLine & { time: number | null }

const chord = /^[A-G](?:#|b)?(?:m|maj|min|dim|aug|sus|add|M)?\d*(?:[#b]\d+)?(?:\/[A-G](?:#|b)?)?$/

export function parseChart(input: string): ChartLine[] {
  const result: ChartLine[] = []
  const rows = input.replace(/\r\n?/g, '\n').split('\n')
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i].replace(/\t/g, '    ').trimEnd()
    if (!row.trim()) continue
    const tokens = [...row.matchAll(/\S+/g)]
    const isChordRow = tokens.length > 0 && tokens.every(match => chord.test(match[0]))
    if (isChordRow && i + 1 < rows.length && rows[i + 1].trim()) {
      const lyrics = rows[++i].replace(/\t/g, '    ').trimEnd()
      result.push({ text: lyrics, chords: tokens.map(match => ({ offset: match.index, name: match[0] })) })
      continue
    }
    const found: Chord[] = []
    let text = ''
    let from = 0
    for (const match of row.matchAll(/\[([^\]]+)\]/g)) {
      if (!chord.test(match[1])) continue
      text += row.slice(from, match.index)
      found.push({ offset: text.length, name: match[1] })
      from = match.index + match[0].length
    }
    text += row.slice(from)
    result.push({ text, chords: found })
  }
  return result
}

export function parseLrc(input: string): TimedLine[] {
  const result: TimedLine[] = []
  for (const row of input.split(/\r?\n/)) {
    const stamps = [...row.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)]
    if (!stamps.length) continue
    const text = row.slice(stamps[stamps.length - 1].index + stamps[stamps.length - 1][0].length).trim()
    if (!text) continue
    for (const stamp of stamps) {
      const fraction = stamp[3] ? Number('0.' + stamp[3]) : 0
      result.push({ text, time: Number(stamp[1]) * 60 + Number(stamp[2]) + fraction })
    }
  }
  return result.sort((a, b) => a.time - b.time)
}

const normalize = (value: string) => value.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, '')

export function alignChart(chart: ChartLine[], lyrics: TimedLine[]): DisplayLine[] {
  if (!chart.length) return lyrics.map(line => ({ ...line, chords: [] }))
  const used = new Set<number>()
  let searchFrom = 0
  return chart.map(line => {
    const key = normalize(line.text)
    let match = -1
    if (key) {
      for (let index = searchFrom; index < lyrics.length; index++) {
        if (!used.has(index) && normalize(lyrics[index].text) === key) { match = index; break }
      }
      if (match < 0) {
        for (let index = 0; index < lyrics.length; index++) {
          if (!used.has(index) && normalize(lyrics[index].text) === key) { match = index; break }
        }
      }
    }
    if (match >= 0) { used.add(match); searchFrom = match + 1 }
    return { ...line, time: match >= 0 ? lyrics[match].time : null }
  })
}

export function chordRow(chords: Chord[]): string {
  let row = ''
  for (const entry of chords) row += ' '.repeat(Math.max(0, entry.offset - row.length)) + entry.name
  return row.trimEnd()
}

export function chordWordOffset(text: string, offset: number): number {
  if (!text) return 0
  const isWord = (character: string) => /[\p{L}\p{N}]/u.test(character)
  let index = Math.max(0, Math.min(Math.floor(offset), text.length - 1))
  while (index < text.length - 1 && !isWord(text[index])) index++
  while (index > 0 && isWord(text[index - 1])) index--
  return index
}

export function chordLanes(labels: readonly { left: number; width: number }[], gap = 8): { rows: number[]; count: number } {
  const ends: number[] = []
  const rows = Array<number>(labels.length)
  const order = labels.map((_, index) => index).sort((a, b) => labels[a].left - labels[b].left)
  for (const index of order) {
    const { left, width } = labels[index]
    let row = ends.findIndex(end => left >= end + gap)
    if (row < 0) row = ends.length
    ends[row] = left + width
    rows[index] = row
  }
  return { rows, count: ends.length }
}

export function matchChords(chart: ChartLine[], lyrics: readonly { text: string }[]): Array<ChartLine | null> {
  const matched: Array<ChartLine | null> = Array.from({ length: lyrics.length }, () => null)
  const templates = new Map<string, ChartLine[]>()
  let searchFrom = 0
  for (const line of chart) {
    if (!line.chords.length) continue
    const key = normalize(line.text)
    if (!key) continue
    const choices = templates.get(key) ?? []
    choices.push(line)
    templates.set(key, choices)
    let index = lyrics.findIndex((lyric, at) => at >= searchFrom && !matched[at] && normalize(lyric.text) === key)
    if (index < 0) index = lyrics.findIndex((lyric, at) => !matched[at] && normalize(lyric.text) === key)
    if (index < 0) continue
    matched[index] = line
    searchFrom = index + 1
  }
  const occurrences = new Map<string, number>()
  for (let index = 0; index < lyrics.length; index++) {
    const key = normalize(lyrics[index].text)
    const choices = templates.get(key)
    if (!choices?.length) continue
    const occurrence = occurrences.get(key) ?? 0
    if (!matched[index]) matched[index] = choices[occurrence % choices.length]
    occurrences.set(key, occurrence + 1)
  }
  return matched
}
