import { useRef, useState } from 'react'
import { Database, Download, FileUp, Plus, RefreshCw, X } from 'lucide-react'
import { exportCsv, inputFromMatch, matchInput, oddsFields, parseMatch, previewCsv } from './csv.ts'
import type { MatchInput } from './csv.ts'
import type { Match } from './matches.ts'

export function downloadCsv(name: string, matches: Match[]) {
  const url = URL.createObjectURL(new Blob([exportCsv(matches)], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function DataPanel({ userMatches, mode, switchMode, syncedAt, syncAvailable, autoSync, setAutoSync, syncing, syncNow, importMatches, newMatch }:
  {
    userMatches: Match[]; mode: boolean; switchMode: (demo: boolean) => void; syncedAt?: string
    syncAvailable: boolean; autoSync: boolean; setAutoSync: (enabled: boolean) => void; syncing: boolean
    syncNow: () => void; importMatches: (matches: Match[]) => void; newMatch: () => void
  }) {
  const [country, setCountry] = useState('')
  const [league, setLeague] = useState('')
  const [preview, setPreview] = useState<ReturnType<typeof previewCsv>>()
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  async function loadFile(file?: File) {
    if (!file) return
    setPending(true)
    setMessage('')
    setPreview(undefined)
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('Il file supera 20 MB. Dividilo in più CSV.')
      setPreview(previewCsv(await file.text(), country.trim(), league.trim()))
    } catch (error) {
      setMessage((error as Error).message)
    } finally {
      setPending(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  return <section className="data-cards" aria-label="Gestione dei dati">
    <article className="card data-card">
      <div className="data-icon"><FileUp size={21} /></div>
      <h2>Importa partite e quote</h2>
      <p className="muted">Carica il modello compilato o un CSV Football-Data.co.uk. Paese e campionato servono quando mancano nel file.</p>
      <div className="range-fields">
        <label className="field">Paese di riferimento<input value={country} onChange={event => { setCountry(event.target.value); setPreview(undefined) }} placeholder="Es. Italia" /></label>
        <label className="field">Campionato di riferimento<input value={league} onChange={event => { setLeague(event.target.value); setPreview(undefined) }} placeholder="Es. Serie A" /></label>
      </div>
      <div className="button-row">
        <input ref={fileInput} type="file" accept=".csv,text/csv,text/tab-separated-values" aria-label="File CSV" className="visually-hidden" tabIndex={-1}
          onChange={event => { void loadFile(event.target.files?.[0]) }} />
        <button className="button primary" disabled={pending} onClick={() => fileInput.current?.click()}><FileUp size={16} /> {pending ? 'Lettura…' : 'Scegli CSV'}</button>
        <button className="button secondary" onClick={() => downloadCsv('modello-calcio-filtri.csv', [])}><Download size={16} /> Modello CSV</button>
      </div>
      {message && <p className="notice error" role="alert">{message}</p>}
      {preview && <div className="notice" role="status">
        <strong>{preview.matches.length} valide · {preview.rejected} scartate · {preview.duplicates} doppioni</strong>
        {preview.errors.length > 0 && <ul>{preview.errors.map(error => <li key={error}>{error}</li>)}</ul>}
        {preview.matches.length > 0 && <button className="button primary" onClick={() => {
          importMatches(preview.matches)
          setPreview(undefined)
        }}>Importa {preview.matches.length} partite</button>}
      </div>}
    </article>
    <article className="card data-card">
      <div className="data-icon"><Database size={21} /></div>
      <h2>Dati personali</h2>
      <p className="muted">Aggiungi le partite a mano o esporta quelle presenti. I tuoi dati restano nel browser di questo dispositivo.</p>
      <div className="button-row">
        <button className="button primary" onClick={newMatch}><Plus size={16} /> Inserisci partita</button>
        <button className="button secondary" disabled={!userMatches.length}
          onClick={() => downloadCsv('calcio-filtri-partite.csv', userMatches)}><Download size={16} /> Esporta partite</button>
      </div>
      <div className="data-mode">
        <strong>Archivio visualizzato</strong>
        <div className="segmented" aria-label="Archivio visualizzato">
          <button type="button" aria-pressed={mode} onClick={() => switchMode(true)}>Demo</button>
          <button type="button" aria-pressed={!mode} onClick={() => switchMode(false)}>Personale</button>
        </div>
      </div>
    </article>
    <article className="card data-card sync-card">
      <div className="data-icon"><RefreshCw size={21} /></div>
      <div><h2>Aggiornamento da una fonte CSV</h2>
        <p className="muted">{syncAvailable ? 'Con la web app aperta i dati possono aggiornarsi ogni 30 minuti. Puoi anche avviare un aggiornamento a mano.'
          : 'Per usare l’aggiornamento automatico, configura su Cloudflare un URL CSV che sei autorizzato a usare.'}</p>
        {syncedAt && <p className="muted small">Ultimo aggiornamento {new Date(syncedAt).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })}</p>}
        {syncAvailable && <div className="button-row"><label className="check-label">
          <input type="checkbox" checked={autoSync} onChange={event => setAutoSync(event.target.checked)} /> Aggiornamento automatico</label>
          <button className="button secondary" disabled={syncing} onClick={syncNow}><RefreshCw size={16} /> {syncing ? 'Aggiornamento…' : 'Aggiorna ora'}</button></div>}
      </div>
    </article>
  </section>
}

export function MatchEditor({ match, close, save, remove }: { match?: Match; close: () => void; save: (match: Match) => void; remove?: () => void }) {
  const [input, setInput] = useState<MatchInput>(() => match ? inputFromMatch(match) : matchInput())
  const [error, setError] = useState('')
  function field(key: keyof MatchInput, title: string, options: { placeholder?: string; required?: boolean; numeric?: boolean } = {}) {
    return <label className="field" key={key}>{title}<input value={input[key]} maxLength={140} required={options.required}
      inputMode={options.numeric ? 'decimal' : 'text'} placeholder={options.placeholder}
      onChange={event => setInput({ ...input, [key]: event.target.value })} /></label>
  }
  return <dialog ref={element => {
    if (element && !element.open) element.showModal()
  }} onCancel={event => { event.preventDefault(); close() }} aria-labelledby="editor-title">
    <form className="match-editor" onSubmit={event => {
      event.preventDefault()
      try { save(parseMatch(input)) } catch (failure) { setError((failure as Error).message) }
    }}>
      <header className="editor-heading"><h2 id="editor-title">{match ? 'Modifica partita' : 'Inserisci partita'}</h2>
        <button type="button" className="icon-button" aria-label="Chiudi modifica" onClick={close}><X size={19} /></button></header>
      <div className="editor-fields">
        {field('paese', 'Paese', { required: true })}{field('campionato', 'Campionato', { required: true })}
        {field('casa', 'Squadra di casa', { required: true })}{field('trasferta', 'Squadra in trasferta', { required: true })}
        {field('data_ora', 'Data e ora in Italia', { required: true, placeholder: '2026-12-10T20:45' })}
        {field('fonte', 'Fonte delle quote', { placeholder: 'Es. Nome del fornitore' })}
      </div>
      <p className="muted small">Usa AAAA-MM-GGTHH:MM. Puoi lasciare solo la data se l’orario è da definire.</p>
      <fieldset><legend>Quote decimali pre-partita</legend><div className="editor-fields odds-editor">
        {oddsFields.map(item => field(item.field, `Quota ${item.title}`, { numeric: true }))}
      </div></fieldset>
      <div className="editor-fields">
        {field('gol_casa', 'Gol casa a fine partita', { numeric: true })}
        {field('gol_trasferta', 'Gol trasferta a fine partita', { numeric: true })}
        {field('quote_rilevate_il', 'Data e ora di rilevazione delle quote', { placeholder: 'Facoltativa · AAAA-MM-GGTHH:MM' })}
      </div>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="button-row editor-actions">
        {remove && <button type="button" className="button danger" onClick={remove}>Elimina partita</button>}
        <button type="button" className="button secondary" onClick={close}>Annulla</button>
        <button className="button primary">Salva partita</button>
      </div>
    </form>
  </dialog>
}
