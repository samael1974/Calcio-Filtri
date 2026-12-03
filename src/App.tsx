import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownToLine, CalendarDays, ChartNoAxesColumn, Database, Flag, Goal, ListFilter, Plus, Search, TicketPercent } from 'lucide-react'
import { DataPanel, downloadCsv, MatchEditor } from './DataPanel.tsx'
import { buildFilters, FiltersPanel } from './FiltersPanel.tsx'
import type { FilterDraft } from './FiltersPanel.tsx'
import { MatchTable } from './MatchTable.tsx'
import { previewCsv } from './csv.ts'
import { demoMatches } from './demo.ts'
import { emptyFilters, filterMatches, isHistorical, isUpcoming, marketWon, markets, mergeMatches, todayAtRome } from './matches.ts'
import type { Filters, Market, Match, Metric, Preset } from './matches.ts'
import { emptyWorkspace, readWorkspace, storeWorkspace } from './storage.ts'
import type { Workspace } from './storage.ts'

const views = [
  { id: 'partite', title: 'Partite', icon: CalendarDays },
  { id: 'storico', title: 'Test storico', icon: ChartNoAxesColumn },
  { id: 'dati', title: 'Dati', icon: Database },
] as const

type View = (typeof views)[number]['id']
const viewFromHash = () => views.find(item => `#${item.id}` === window.location.hash)?.id
const number = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 })
const demo = demoMatches()

export function App() {
  const [view, setView] = useState<View>(viewFromHash() ?? 'partite')
  const [workspace, setWorkspace] = useState<Workspace>(emptyWorkspace)
  const [ready, setReady] = useState(false)
  const [storageError, setStorageError] = useState('')
  const writeQueue = useRef(Promise.resolve())
  const loaded = useRef<Workspace | undefined>(undefined)
  const [metric, setMetric] = useState<Metric>('odds')
  const [drafts, setDrafts] = useState<FilterDraft[]>([])
  const [mobileFilters, setMobileFilters] = useState(false)
  const [query, setQuery] = useState('')
  const [competition, setCompetition] = useState('')
  const [upcomingDay, setUpcomingDay] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [evaluatedMarket, setEvaluatedMarket] = useState<Market>('over25')
  const [editor, setEditor] = useState<{ match?: Match }>()
  const [message, setMessage] = useState('')
  const [syncAvailable, setSyncAvailable] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const syncInProgress = useRef(false)
  const [now, setNow] = useState(Date.now)

  function navigate(next: View) {
    window.location.hash = next
    setView(next)
  }

  useEffect(() => {
    const onHashChange = () => {
      const next = viewFromHash()
      if (next) setView(next)
    }
    window.addEventListener('hashchange', onHashChange)
    const tick = window.setInterval(() => setNow(Date.now()), 20_000)
    return () => { window.removeEventListener('hashchange', onHashChange); window.clearInterval(tick) }
  }, [])

  useEffect(() => {
    let mounted = true
    void readWorkspace().then(data => {
      if (mounted) { loaded.current = data; setWorkspace(data) }
    }).catch(() => {
      if (mounted) setStorageError('Archivio locale non disponibile. Esporta i dati prima di chiudere la pagina.')
    }).finally(() => { if (mounted) setReady(true) })
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    if (!ready || loaded.current === workspace) return
    writeQueue.current = writeQueue.current.catch(() => undefined).then(() => storeWorkspace(workspace))
      .then(() => { setStorageError('') })
      .catch(() => { setStorageError('Salvataggio locale non riuscito. Esporta i dati prima di chiudere la pagina.') })
  }, [ready, workspace])

  useEffect(() => {
    const controller = new AbortController()
    void fetch('/api/sync', { method: 'HEAD', signal: controller.signal }).then(response => {
      setSyncAvailable(response.headers.get('X-Calcio-Sync') === 'ready')
    }).catch(() => undefined)
    return () => controller.abort()
  }, [])

  async function synchronize(showFeedback: boolean) {
    if (syncInProgress.current) return
    syncInProgress.current = true
    setSyncing(true)
    try {
      const response = await fetch('/api/sync', { cache: 'no-store', signal: AbortSignal.timeout(20_000) })
      if (!response.ok || response.headers.get('X-Calcio-Sync') !== 'ready') throw new Error('Fonte CSV non disponibile.')
      const imported = previewCsv(await response.text())
      if (!imported.matches.length || imported.rejected) throw new Error('Il CSV remoto è vuoto o contiene righe non valide.')
      setWorkspace(current => ({ ...current, synced: imported.matches, syncedAt: new Date().toISOString(), demo: showFeedback ? false : current.demo }))
      if (showFeedback) setMessage(`${imported.matches.length} partite caricate dalla fonte CSV.`)
    } catch (error) {
      setMessage(`${(error as Error).message} I dati precedenti sono disponibili.`)
    } finally { syncInProgress.current = false; setSyncing(false) }
  }

  useEffect(() => {
    if (!ready || !workspace.autoSync || !syncAvailable) return
    if (!workspace.syncedAt || Date.now() - Date.parse(workspace.syncedAt) >= 1_800_000) void synchronize(false)
    const timer = window.setInterval(() => { void synchronize(false) }, 1_800_000)
    return () => window.clearInterval(timer)
  }, [ready, workspace.autoSync, syncAvailable])

  const userMatches = useMemo(() => mergeMatches(workspace.synced, workspace.manual), [workspace.synced, workspace.manual])
  const matches = workspace.demo ? demo : userMatches
  const isHistoricalView = view === 'storico'
  const dateError = isHistoricalView && from && to && from > to
  const filters = buildFilters(metric, drafts)
  const matchPool = useMemo(() => matches.filter(match => isHistoricalView ? isHistorical(match, now) : isUpcoming(match, now)), [matches, isHistoricalView, now])
  const upcoming = useMemo(() => matches.filter(match => isUpcoming(match, now)), [matches, now])
  const competitions = Array.from(new Map(matchPool.map(match => [JSON.stringify([match.country, match.league]), `${match.country} · ${match.league}`])))
    .sort((left, right) => left[1].localeCompare(right[1], 'it'))
  const activeCompetition = competitions.some(([key]) => key === competition) ? competition : ''
  const search = query.trim().toLocaleLowerCase('it-IT')
  const candidates = matchPool.filter(match => {
    const day = match.kickoff.length === 10 ? match.kickoff : todayAtRome(Date.parse(match.kickoff))
    return (!activeCompetition || JSON.stringify([match.country, match.league]) === activeCompetition)
      && (!search || `${match.home} ${match.away} ${match.country} ${match.league}`.toLocaleLowerCase('it-IT').includes(search))
      && (isHistoricalView ? (!from || day >= from) && (!to || day <= to) : !upcomingDay || day === upcomingDay)
  })
  const outcome = filterMatches(candidates, filters ?? emptyFilters)
  const results = filters && !dateError ? outcome.selected.sort((left, right) => isHistoricalView
    ? right.kickoff.localeCompare(left.kickoff) : left.kickoff.localeCompare(right.kickoff)) : []
  const hits = isHistoricalView ? results.filter(match => match.score && marketWon(match.score, evaluatedMarket)).length : 0

  function savePreset(name: string, value: Filters) {
    setWorkspace(current => ({ ...current, presets: [...current.presets, { ...value, name, id: crypto.randomUUID() }] }))
    setMessage(`Filtro «${name}» salvato.`)
  }

  function loadPreset(preset: Preset) {
    setMetric(preset.metric)
    setDrafts(preset.rules.map(rule => ({ market: rule.market, min: rule.min?.toString() ?? '', max: rule.max?.toString() ?? '' })))
  }

  function updatePartite(imported: Match[]) {
    setWorkspace(current => ({ ...current, manual: mergeMatches(current.manual, imported), demo: false }))
    setMessage(`${imported.length} partite importate nell’archivio personale.`)
  }

  const pageHeading = view === 'dati' ? 'Gestione dati' : isHistoricalView ? 'Test sullo storico' : 'Partite in programma'
  const cards = isHistoricalView ? [
    { label: 'Partite nel test', value: results.length, icon: CalendarDays },
    { label: 'Esiti centrati', value: hits, icon: Goal },
    { label: 'Frequenza osservata', value: results.length ? `${number.format(100 * hits / results.length)}%` : '—', icon: ChartNoAxesColumn },
  ] : [
    { label: 'Partite future', value: upcoming.length, icon: CalendarDays },
    { label: 'Campionati', value: new Set(upcoming.map(match => JSON.stringify([match.country, match.league]))).size, icon: Flag },
    { label: 'Partite con quote', value: upcoming.filter(match => Object.keys(match.odds).length).length, icon: TicketPercent },
  ]

  return <>
    <a className="skip-link" href="#contenuto">Vai al contenuto</a>
    <header className="topbar">
      <div className="topbar-inner">
        <a className="brand" href="#partite"><span className="brand-icon"><Goal size={23} strokeWidth={2.2} /></span><span>Calcio Filtri</span></a>
        <nav className="navigation" aria-label="Principale">
          {views.map(({ id, title, icon: Icon }) => <a href={`#${id}`} key={id} aria-current={view === id ? 'page' : undefined}
            onClick={() => setView(id)}><Icon size={17} /> {title}</a>)}
        </nav>
        <button className={`dataset-pill${workspace.demo ? '' : ' personal'}`} type="button" onClick={() => navigate('dati')}>
          <span />{workspace.demo ? 'Dati dimostrativi' : 'Dati personali'}
        </button>
      </div>
    </header>
    <main id="contenuto" className="main" tabIndex={-1}>
      <section className="hero" aria-labelledby="page-title">
        <div className="pitch" aria-hidden="true"><div className="pitch-box" /></div>
        <div className="hero-content">
          <h1 id="page-title">{pageHeading}</h1>
          <p>{view === 'dati' ? 'Importa, aggiorna e scarica il tuo archivio di partite e quote.'
            : isHistoricalView ? 'Applica le soglie pre-partita agli incontri conclusi e confrontale con gli esiti effettivi.'
              : 'Trova gli incontri che rientrano nei tuoi criteri e confronta le quote pre-partita.'}</p>
        </div>
        {view === 'partite' && <button className="button hero-button" onClick={() => navigate('dati')}><Plus size={19} /> Aggiungi dati</button>}
      </section>
      {storageError && <p className="notice error" role="alert">{storageError}</p>}
      {message && <div className="notice app-message" role="status">{message}<button className="text-button button" onClick={() => setMessage('')}>Chiudi</button></div>}
      {!ready ? <p className="notice" role="status">Apertura dell’archivio…</p> : view === 'dati' ? <>
        <DataPanel userMatches={userMatches} mode={workspace.demo} switchMode={value => setWorkspace(current => ({ ...current, demo: value }))}
          syncedAt={workspace.syncedAt} syncAvailable={syncAvailable} autoSync={Boolean(workspace.autoSync)}
          setAutoSync={enabled => setWorkspace(current => ({ ...current, autoSync: enabled }))}
          syncing={syncing} syncNow={() => { void synchronize(true) }} importMatches={updatePartite} newMatch={() => setEditor({})} />
        {userMatches.length > 0 && <section className="card results-panel personal-table">
          <div className="results-heading"><h2>Archivio personale</h2><span className="results-count">{userMatches.length}</span></div>
          <MatchTable matches={userMatches} onEdit={match => setEditor({ match })} />
        </section>}
      </> : <>
        <div className="stats" aria-label="Riepilogo">
          {cards.map(({ value, label, icon: Icon }) => <article className="card stat" key={label}>
            <div className="stat-icon"><Icon size={21} /></div>
            <div><p>{label}</p><strong>{value}</strong></div>
          </article>)}
        </div>
        <div className="work-area">
          <button type="button" className="button secondary mobile-filter" aria-expanded={mobileFilters}
            aria-controls="filter-slot" onClick={() => setMobileFilters(value => !value)}><ListFilter size={17} />
            Filtri{filters?.rules.length ? ` (${filters.rules.length})` : ''}</button>
          <div className="filter-slot" id="filter-slot" data-expanded={mobileFilters}>
          <FiltersPanel metric={metric} setMetric={setMetric} drafts={drafts} setDrafts={setDrafts}
            presets={workspace.presets} loadPreset={loadPreset} savePreset={savePreset}
            removePreset={id => setWorkspace(current => ({ ...current, presets: current.presets.filter(preset => preset.id !== id) }))} />
          </div>
          <section className="results-panel card" aria-labelledby="results-title">
            <div className="results-heading"><ListFilter size={20} /><h2 id="results-title">{isHistoricalView ? 'Esiti del test' : 'Partite trovate'}</h2>
              <span className="results-count" aria-live="polite">{results.length}</span>
              {!workspace.demo && !!results.length && <button className="button text-button push" onClick={() => downloadCsv('calcio-filtri-selezione.csv', results)}>
                <ArrowDownToLine size={16} /> Esporta</button>}
            </div>
            <div className={`match-tools${isHistoricalView ? '' : ' upcoming-tools'}`}>
              <label className="search-field"><Search size={17} /><span className="visually-hidden">Cerca squadra o campionato</span><input value={query}
                onChange={event => setQuery(event.target.value)} placeholder="Cerca squadra o campionato" /></label>
              <select aria-label="Campionato" value={activeCompetition} onChange={event => setCompetition(event.target.value)}>
                <option value="">Tutti i campionati</option>
                {competitions.map(([key, title]) => <option value={key} key={key}>{title}</option>)}
              </select>
              {!isHistoricalView && <label className="day-filter"><span>Data</span><input aria-label="Data della partita" type="date" value={upcomingDay}
                onChange={event => setUpcomingDay(event.target.value)} /></label>}
            </div>
            {isHistoricalView && <div className="match-tools historical-tools">
              <label className="field">Esito da misurare<select value={evaluatedMarket}
                onChange={event => setEvaluatedMarket(event.target.value as Market)}>
                {markets.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
              </select></label>
              <label className="field">Dal<input type="date" value={from} onChange={event => setFrom(event.target.value)} /></label>
              <label className="field">Al<input type="date" value={to} onChange={event => setTo(event.target.value)} /></label>
            </div>}
            {dateError && <p className="match-note error" role="alert">La data finale deve coincidere con quella iniziale o seguirla.</p>}
            {!dateError && filters && outcome.missing > 0 && <p className="match-note" role="status">{outcome.missing} partite escluse perché manca una quota richiesta dai filtri.</p>}
            {isHistoricalView && <p className="match-note">La frequenza è calcolata sui risultati disponibili. Per le quote senza orario di rilevazione vale la provenienza pre-partita dichiarata all’importazione.</p>}
            <MatchTable key={JSON.stringify([view, query, activeCompetition, upcomingDay, from, to, filters])} matches={results} filters={filters}
              evaluatedMarket={isHistoricalView ? evaluatedMarket : undefined}
              emptyMessage={!filters || dateError ? 'Correggi i filtri per vedere i risultati.'
                : !matchPool.length ? 'Aggiungi partite dall’area Dati.' : undefined} />
          </section>
        </div>
      </>}
      <footer>Orari in Italia · Quote decimali · {workspace.demo ? 'Partite, risultati e quote della demo sono simulati' : 'Archivio salvato su questo dispositivo'}</footer>
    </main>
    {editor && <MatchEditor match={editor.match} close={() => setEditor(undefined)} save={match => {
      const previousId = editor.match?.id
      setWorkspace(current => ({ ...current, demo: false, manual: mergeMatches(
        current.manual.filter(item => item.id !== previousId), [match]),
      }))
      setEditor(undefined)
      setMessage('Partita salvata nell’archivio personale.')
    }} remove={editor.match && workspace.manual.some(match => match.id === editor.match?.id) ? () => {
      if (window.confirm('Vuoi rimuovere questa partita dall’archivio personale?')) {
        setWorkspace(current => ({ ...current, manual: current.manual.filter(match => match.id !== editor.match?.id) }))
        setEditor(undefined)
      }
    } : undefined} />}
  </>
}
