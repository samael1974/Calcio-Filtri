import { useState } from 'react'
import { Bookmark, Plus, SlidersHorizontal, X } from 'lucide-react'
import { markets, parseDecimal } from './matches.ts'
import type { Filters, Market, Metric, Preset } from './matches.ts'

const marketLabels: Record<Market, string> = {
  home: '1 · Casa', draw: 'X · Pareggio', away: '2 · Trasferta', noDraw: '12 · Senza pareggio',
  btts: 'Gol · Entrambe', noBtts: 'No Gol', under25: 'Under 2,5', over25: 'Over 2,5',
}

export type FilterDraft = { market: Market; min: string; max: string }

export function buildFilters(metric: Metric, drafts: FilterDraft[]): Filters | undefined {
  const rules = []
  for (const draft of drafts) {
    const min = parseDecimal(draft.min)
    const max = parseDecimal(draft.max)
    if ((draft.min.trim() && min === undefined) || (draft.max.trim() && max === undefined)
      || (min !== undefined && max !== undefined && min > max)
      || [min, max].some(value => value !== undefined && (metric === 'odds' ? value <= 1 : value > 100))) return undefined
    if (min !== undefined || max !== undefined) rules.push({ market: draft.market, min, max })
  }
  return { metric, rules }
}

export function FiltersPanel({ metric, setMetric, drafts, setDrafts, presets, loadPreset, savePreset, removePreset }:
  {
    metric: Metric; setMetric: (metric: Metric) => void; drafts: FilterDraft[]; setDrafts: (drafts: FilterDraft[]) => void
    presets: Preset[]; loadPreset: (preset: Preset) => void
    savePreset: (name: string, filters: Filters) => void; removePreset: (id: string) => void
  }) {
  const [name, setName] = useState('')
  const [market, setMarket] = useState<Market>('over25')
  const [selectedPreset, setSelectedPreset] = useState('')
  const [editingName, setEditingName] = useState(false)
  const available = markets.filter(item => !drafts.some(rule => rule.market === item.id))
  const nextMarket = available.find(item => item.id === market)?.id ?? available[0]?.id
  const validFilters = buildFilters(metric, drafts)

  function update(marketToEdit: Market, field: 'min' | 'max', value: string) {
    setDrafts(drafts.map(rule => rule.market === marketToEdit ? { ...rule, [field]: value } : rule))
  }

  return <aside className="filter-panel card" aria-labelledby="filters-title">
    <div className="panel-heading"><SlidersHorizontal size={19} /><h2 id="filters-title">Filtri</h2>
      {!!drafts.length && <button className="button text-button push" onClick={() => setDrafts([])}>Azzera</button>}
    </div>
    <label className="field">Misura
      <select value={metric} onChange={event => {
        const nextMetric = event.target.value as Metric
        setMetric(nextMetric)
        setDrafts(drafts.map(draft => ({ ...draft, min: '', max: '' })))
      }}>
        <option value="odds">Quote decimali</option>
        <option value="implied">Probabilità implicite (%)</option>
      </select>
    </label>
    {metric === 'implied' && <p className="muted small">Percentuale ricavata dalla quota (100 ÷ quota), con margine della fonte.</p>}
    <div className="rules">
      {drafts.map(rule => {
        const title = markets.find(item => item.id === rule.market)?.title
        return <div className="rule" key={rule.market}>
          <div className="rule-title"><strong>{title}</strong>
            <button type="button" className="icon-button" aria-label={`Rimuovi filtro ${title}`}
              onClick={() => setDrafts(drafts.filter(item => item.market !== rule.market))}><X size={15} /></button></div>
          <div className="range-fields">
            <label className="field">Minimo<input aria-label={`Minimo ${title}`} inputMode="decimal" value={rule.min}
              placeholder={metric === 'odds' ? '1,50' : '40'} onChange={event => update(rule.market, 'min', event.target.value)} /></label>
            <label className="field">Massimo<input aria-label={`Massimo ${title}`} inputMode="decimal" value={rule.max}
              placeholder={metric === 'odds' ? '2,50' : '70'} onChange={event => update(rule.market, 'max', event.target.value)} /></label>
          </div>
        </div>
      })}
    </div>
    {!validFilters && <p className="notice error" role="alert">Controlla i valori. Il minimo deve precedere o coincidere con il massimo.</p>}
    {nextMarket && <div className="field add-filter">
      <label htmlFor="market-to-add">Mercato</label>
      <div className="inline-fields">
        <select id="market-to-add" value={nextMarket} onChange={event => setMarket(event.target.value as Market)}>
          {available.map(item => <option value={item.id} key={item.id}>{marketLabels[item.id]}</option>)}
        </select>
        <button className="icon-button filled" aria-label="Aggiungi filtro" title="Aggiungi filtro"
          onClick={() => setDrafts([...drafts, { market: nextMarket, min: '', max: '' }])}><Plus size={19} /></button>
      </div>
    </div>}
    <div className="preset-section">
      <div className="subheading"><Bookmark size={16} /><h3>Filtri salvati</h3></div>
      {presets.length > 0 && <div className="inline-fields">
        <select aria-label="Carica filtro salvato" value={presets.some(preset => preset.id === selectedPreset) ? selectedPreset : ''}
          onChange={event => {
            setSelectedPreset(event.target.value)
            const preset = presets.find(item => item.id === event.target.value)
            if (preset) loadPreset(preset)
          }}>
          <option value="">Scegli un filtro</option>
          {presets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
        </select>
        {presets.some(preset => preset.id === selectedPreset) && <button className="icon-button" aria-label="Elimina filtro salvato"
          onClick={() => {
            if (window.confirm('Vuoi eliminare questo filtro salvato?')) {
              removePreset(selectedPreset)
              setSelectedPreset('')
            }
          }}><X size={16} /></button>}
      </div>}
      {editingName ? <form className="preset-form" onSubmit={event => {
        event.preventDefault()
        if (name.trim() && validFilters?.rules.length) {
          savePreset(name.trim(), validFilters)
          setEditingName(false)
          setName('')
        }
      }}>
        <label className="field">Nome del filtro<input required maxLength={70} value={name} onChange={event => setName(event.target.value)} /></label>
        <div className="inline-fields"><button className="button secondary" type="button" onClick={() => setEditingName(false)}>Annulla</button>
          <button className="button primary" disabled={!validFilters?.rules.length}>Salva</button></div>
      </form> : <button className="button secondary full" disabled={!validFilters?.rules.length} onClick={() => setEditingName(true)}>
        <Plus size={16} /> Salva filtri attivi</button>}
    </div>
  </aside>
}
