import assert from 'node:assert/strict'
import { test } from 'node:test'
import { alignChart, chordLanes, chordRow, chordWordOffset, matchChords, parseChart, parseLrc } from '../src/song.ts'

test('inline chords preserve word positions', () => {
  const [line] = parseChart('[Am]Первая [G]строка')
  assert.equal(line.text, 'Первая строка')
  assert.deepEqual(line.chords, [{ offset: 0, name: 'Am' }, { offset: 7, name: 'G' }])
  assert.equal(chordRow(line.chords), 'Am     G')
})

test('chord row above lyrics is accepted', () => {
  const [line] = parseChart('Am       G\nПервая строка')
  assert.equal(line.text, 'Первая строка')
  assert.deepEqual(line.chords, [{ offset: 0, name: 'Am' }, { offset: 9, name: 'G' }])
})

test('repeated LRC lines align in playback order', () => {
  const chart = parseChart('[Am]Ёж и свет\n[G]Ёж и свет')
  const lyrics = parseLrc('[00:01.50]Еж и свет\n[00:03.00]Еж и свет')
  assert.deepEqual(alignChart(chart, lyrics).map(line => line.time), [1.5, 3])
})

test('native lyric rows keep chord order through repeated chorus', () => {
  const chart = parseChart('[Am]Ёж и свет\n[G]Ёж и свет\n[F]Другая строка')
  const lyrics = [{ text: 'Еж и свет' }, { text: 'Еж и свет!' }, { text: 'Другая строка' }]
  assert.deepEqual(matchChords(chart, lyrics).map(line => line?.chords[0]?.name), ['Am', 'G', 'F'])
})

test('chord position snaps to the start of the word', () => {
  assert.equal(chordWordOffset('как Лоскутник', 9), 4)
  assert.equal(chordWordOffset('Новый день', 0), 0)
  assert.equal(chordWordOffset('Новый день', 6), 6)
})

test('a chorus written once supplies chords to its later repeat', () => {
  const chart = parseChart('[Am]Первая строка\n[G]Вторая строка')
  const lyrics = [{ text: 'Первая строка' }, { text: 'Вторая строка' }, { text: 'Первая строка' }, { text: 'Вторая строка' }, { text: 'Без подбора' }]
  assert.deepEqual(matchChords(chart, lyrics).map(line => line?.chords[0]?.name), ['Am', 'G', 'Am', 'G', undefined])
})

test('nearby chord labels use separate rows without changing their word positions', () => {
  assert.deepEqual(chordLanes([
    { left: 100, width: 36 }, { left: 119, width: 30 }, { left: 220, width: 28 },
  ]), { rows: [0, 1, 0], count: 2 })
})
