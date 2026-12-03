import { useState } from 'react'
import { CalendarDays, Check, ChevronLeft, ChevronRight, CircleDashed, PencilLine, X } from 'lucide-react'
import { formatDate, formatTime, marketWon, markets, metricValue } from './matches.ts'
import type { Filters, Match, Market } from './matches.ts'

const oddsFormatter = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const percentFormatter = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 })
const groups = [markets.slice(0, 4), markets.slice(4, 6), markets.slice(6, 8)]
const labels = ['1X2 / 12', 'Gol / No Gol', 'Under / Over 2,5']
const pageSize = 30

export function MatchTable({ matches, filters, evaluatedMarket, onEdit, emptyMessage = 'Prova a cambiare i filtri o il campionato.' }:
  { matches: Match[]; filters?: Filters; evaluatedMarket?: Market; onEdit?: (match: Match) => void; emptyMessage?: string }) {
  const [requestedPage, setPage] = useState(0)
  const lastPage = Math.max(0, Math.ceil(matches.length / pageSize) - 1)
  const page = Math.min(requestedPage, lastPage)
  if (!matches.length) return <div className="empty-results"><CircleDashed size={27} />
    <strong>Nessuna partita corrispondente</strong><p>{emptyMessage}</p></div>
  return <>
    <div className="match-table" role="table" aria-label="Partite e quote decimali">
      <div className="match-head match-grid" role="row">
        <span role="columnheader">Partita</span>
        {labels.map(label => <span role="columnheader" key={label}>{label}</span>)}
        {(evaluatedMarket || onEdit) && <span role="columnheader">{evaluatedMarket ? 'Esito' : 'Modifica'}</span>}
      </div>
      {matches.slice(page * pageSize, (page + 1) * pageSize).map(match => {
        const won = evaluatedMarket && match.score ? marketWon(match.score, evaluatedMarket) : undefined
        return <div className={`match-row match-grid${evaluatedMarket || onEdit ? ' match-row-actions' : ''}`} role="row" key={match.id}>
          <div className="fixture" role="cell">
            <p className="competition">{match.country} · {match.league}</p>
            <div className="teams"><span>{match.home}</span><span>{match.away}</span></div>
            <p className="kickoff"><CalendarDays size={13} /> {formatDate(match.kickoff)}{match.score ? '' : ` · ${formatTime(match.kickoff)}`}</p>
            <p className="quote-source">{match.source}{match.oddsAt ? ` · Quote del ${formatDate(match.oddsAt)} alle ${formatTime(match.oddsAt)}` : ''}</p>
          </div>
          {groups.map(group => <div className="quote-group" role="cell" key={group[0].id}>
            {group.map(item => {
              const active = filters?.rules.some(rule => rule.market === item.id)
              const implied = active && filters?.metric === 'implied' ? metricValue(match, item.id, 'implied') : undefined
              return <div className={`odd${active ? ' active' : ''}`} key={item.id}>
                <span>{item.title}</span><strong aria-label={`${item.title}, ${match.odds[item.id] === undefined ? 'quota assente' : `quota ${oddsFormatter.format(match.odds[item.id]!)}`}`}>
                  {match.odds[item.id] === undefined ? '—' : oddsFormatter.format(match.odds[item.id]!)}</strong>
                {implied !== undefined && <span className="implied">{percentFormatter.format(implied)}%</span>}
              </div>
            })}
          </div>)}
          {evaluatedMarket && <div className="row-action" role="cell">
            {match.score && <strong>{match.score[0]}–{match.score[1]}</strong>}
            {won !== undefined && <span className={`result-state${won ? ' won' : ''}`}>
              {won ? <Check size={14} /> : <X size={14} />} {won ? 'Centro' : 'Mancato'}</span>}
          </div>}
          {onEdit && !evaluatedMarket && <div className="row-action" role="cell">
            <button className="icon-button" aria-label={`Modifica ${match.home} – ${match.away}`} onClick={() => onEdit(match)}><PencilLine size={17} /></button>
          </div>}
        </div>
      })}
    </div>
    {lastPage > 0 && <div className="pagination">
      <button className="button secondary" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /> Precedenti</button>
      <span>Pagina {page + 1} di {lastPage + 1}</span>
      <button className="button secondary" disabled={page === lastPage} onClick={() => setPage(page + 1)}>Successive <ChevronRight size={16} /></button>
    </div>}
  </>
}
