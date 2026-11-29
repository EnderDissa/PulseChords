import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findAmdmSongUrl, isAmdmSongUrl, parseAmdmPage } from '../src/amdm.ts'
import { parseChart } from '../src/song.ts'

test('search uses exact artist and title', () => {
  const html = '<td class="artist_name"><a href="https://amdm.ru/akkordi/ddt/">ДДТ</a> — <a href="https://amdm.ru/akkordi/ddt/123/pustota/">Пустота</a></td>'
  assert.equal(findAmdmSongUrl(html, 'ДДТ', 'Пустота'), 'https://amdm.ru/akkordi/ddt/123/pustota/')
  assert.equal(findAmdmSongUrl(html, 'ДДТ', 'Другая песня'), null)
  assert.equal(isAmdmSongUrl('https://example.org/akkordi/ddt/123/pustota/'), false)
})

test('page extracts chord rows without HTML', () => {
  const html = '<pre itemprop="chordsBlock" class="podbor__text"><div class="podbor__keyword">[Куплет]:</div>Am       G\nПервая строка\nF        E\nВторая строка</pre>'
  const chart = parseChart(parseAmdmPage(html))
  assert.deepEqual(chart.map(line => line.text), ['Первая строка', 'Вторая строка'])
  assert.deepEqual(chart.map(line => line.chords.map(chord => chord.name)), [['Am', 'G'], ['F', 'E']])
})
