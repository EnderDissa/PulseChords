import { useEffect, useState } from 'react'
import { defineAddon, IconButton, useCurrentTrack, type AddonApi } from '@pulsesync/addon-sdk'
import addonConfig from '../addon.config.mjs'
import { NativeLyricsChords } from './native'
import { importAmdm, onChartChange, readChart, saveChart, searchAmdm, type SavedChart } from './provider'
import './style.css'

let openPanel: (() => void) | null = null

function PlayerButton() {
  return <IconButton icon="info" label="PulseChords: управление" onClick={() => openPanel?.()} />
}

function Panel({ api, close }: { api: AddonApi; close: () => void }) {
  const track = useCurrentTrack()
  const trackId = track?.id == null ? '' : String(track.id)
  const artist = track?.artists?.[0]?.name ?? ''
  const title = track?.title ?? ''
  const [saved, setSaved] = useState<{ trackId: string; value: SavedChart }>({ trackId: '', value: { text: '', source: '' } })
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState(false)
  const [urlInput, setUrlInput] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const chart = saved.trackId === trackId ? saved.value : { text: '', source: '' }

  useEffect(() => {
    setDraft('')
    setEditing(false)
    setUrlInput('')
    setMessage('')
    if (!trackId) return
    let cancelled = false
    const refresh = () => {
      void readChart(api, trackId).then(value => {
        if (!cancelled) setSaved({ trackId, value })
      }).catch(() => { if (!cancelled) setMessage('Не удалось прочитать сохранённый подбор') })
    }
    refresh()
    const unsubscribe = onChartChange(changedId => { if (changedId === trackId) refresh() })
    return () => { cancelled = true; unsubscribe() }
  }, [api, trackId])

  const run = async (operation: () => Promise<SavedChart>, success: string) => {
    if (!trackId || loading) return
    setLoading(true)
    setMessage('')
    try {
      const value = await operation()
      setSaved({ trackId, value })
      setDraft(value.text)
      setEditing(false)
      setMessage(success)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось загрузить подбор')
    } finally { setLoading(false) }
  }

  const save = async () => {
    if (!trackId || loading) return
    setLoading(true)
    try {
      await saveChart(api, trackId, draft)
      setSaved({ trackId, value: { text: draft, source: '' } })
      setEditing(false)
      setMessage(draft.trim() ? 'Подбор сохранён' : 'Подбор удалён')
    } catch { setMessage('Не удалось сохранить подбор') }
    finally { setLoading(false) }
  }

  const artists = Array.isArray(track?.artists) ? track.artists.map(item => item.name).filter(Boolean).join(', ') : ''
  return <div className="pc-panel">
    <div className="pc-head">
      <div><strong>PulseChords</strong><div className="pc-track">{title || 'Включите трек'}{artists ? ' — ' + artists : ''}</div></div>
      <button type="button" className="pc-close" onClick={close} aria-label="Закрыть">×</button>
    </div>
    {trackId && <div className="pc-body">
      <div className="pc-summary">{chart.text ? 'Подбор сохранён для этого трека' : 'Подбора пока нет'}</div>
      <div className="pc-import">
        <button type="button" disabled={loading || !artist || !title} onClick={() => { void run(() => searchAmdm(api, trackId, artist, title), 'Подбор найден и сохранён') }}>{loading ? 'Загрузка…' : 'Найти на AmDm'}</button>
        <input type="url" value={urlInput} onChange={event => setUrlInput(event.target.value)} placeholder="Ссылка на подбор AmDm" aria-label="Ссылка на подбор AmDm" />
        <button type="button" disabled={loading || !urlInput.trim()} onClick={() => { void run(() => importAmdm(api, trackId, urlInput.trim()), 'Подбор загружен и сохранён') }}>Загрузить</button>
      </div>
      {chart.source && <div className="pc-source">Источник: <a href={chart.source} target="_blank" rel="noopener noreferrer">AmDm</a></div>}
      <button type="button" className="pc-edit-button" onClick={() => { setDraft(chart.text); setEditing(value => !value); setMessage('') }}>{editing ? 'Отмена' : chart.text ? 'Изменить подбор' : 'Вставить подбор вручную'}</button>
      {editing && <div className="pc-editor">
        <textarea value={draft} onChange={event => setDraft(event.target.value)} placeholder={'[Am]Текст [G]строки\nили:\nAm       G\nТекст строки'} spellCheck={false} />
        <div className="pc-editor-actions"><span>Аккорды в скобках перед словом или строкой над текстом.</span><button type="button" disabled={loading} onClick={() => { void save() }}>Сохранить</button></div>
      </div>}
      {message && <div className="pc-message" role="status">{message}</div>}
    </div>}
  </div>
}

export default defineAddon({
  id: addonConfig.id,
  name: addonConfig.name,
  slots: { playerBarButton: PlayerButton },
  mounts: [{ target: '[data-test-id="FULLSCREEN_PLAYER_MODAL"]', component: NativeLyricsChords }],
  start(api) {
    openPanel = () => { void api.modals.open(({ controller }) => <Panel api={api} close={() => controller.close()} />) }
    return () => { openPanel = null }
  },
})
