import { parseChart } from './song.ts'

const songUrl = /^https:\/\/amdm\.ru\/akkordi\/[^/?#]+\/\d+\/[^/?#]+\/?$/i

export function isAmdmSongUrl(value: string): boolean {
  return songUrl.test(value.trim())
}

function decodeEntities(value: string): string {
  return value.replace(/&(#(?:x[0-9a-f]+|\d+)|amp|lt|gt|quot|apos|nbsp);/gi, (full, entity: string) => {
    const key = entity.toLowerCase()
    if (key.startsWith('#')) {
      const code = key.startsWith('#x') ? Number.parseInt(key.slice(2), 16) : Number.parseInt(key.slice(1), 10)
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : full
    }
    return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' } as Record<string, string>)[key] ?? full
  })
}

const plain = (html: string) => decodeEntities(html.replace(/<[^>]*>/g, '')).replace(/\u00a0/g, ' ').trim()
const normalize = (value: string) => value.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, '')

export function findAmdmSongUrl(html: string, artist: string, title: string): string | null {
  const wantedArtist = normalize(artist)
  const wantedTitle = normalize(title)
  if (!wantedArtist || !wantedTitle) return null
  for (const row of html.matchAll(/<td\b[^>]*class=["'][^"']*artist_name[^"']*["'][^>]*>([\s\S]*?)<\/td>/gi)) {
    const links = [...row[1].matchAll(/<a\b[^>]*href=["'](https:\/\/amdm\.ru\/akkordi\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
    if (links.length < 2) continue
    const artistName = plain(links[0][2])
    const songName = plain(links[1][2])
    const url = links[1][1]
    if (normalize(artistName) === wantedArtist && normalize(songName) === wantedTitle && isAmdmSongUrl(url)) return url
  }
  return null
}

export function parseAmdmPage(html: string): string {
  if (html.length > 1_000_000) throw new Error('Страница слишком большая')
  const block = html.match(/<pre\b[^>]*\bitemprop=["']chordsBlock["'][^>]*>([\s\S]*?)<\/pre>/i)
  if (!block) throw new Error('На странице нет подбора')
  const raw = block[1]
    .replace(/<div\b[^>]*class=["'][^"']*podbor__keyword[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, '')
    .replace(/<br\s*\/?\s*>/gi, '\n')
  const text = decodeEntities(raw.replace(/<[^>]*>/g, ''))
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter(line => !/^\s*[EADGBe]\|/.test(line))
    .join('\n')
    .trim()
  const parsed = parseChart(text)
  if (parsed.filter(line => line.chords.length > 0 && line.text.trim()).length < 2) throw new Error('Не удалось разобрать аккорды')
  return text
}
