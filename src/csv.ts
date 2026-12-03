import { markets, matchId, parseDecimal, parseKickoff, recordedBeforeKickoff, validDate } from './matches.ts'
import type { Match, Score } from './matches.ts'

const columns = {
  home: 'quota_1', draw: 'quota_x', away: 'quota_2', noDraw: 'quota_12',
  btts: 'quota_gol', noBtts: 'quota_no_gol', under25: 'quota_under_25', over25: 'quota_over_25',
} as const
const header = ['data_ora', 'paese', 'campionato', 'casa', 'trasferta', ...Object.values(columns),
  'gol_casa', 'gol_trasferta', 'fonte', 'quote_rilevate_il'] as const
export type MatchInput = Record<(typeof header)[number], string>

export function matchInput(overrides?: Partial<MatchInput>): MatchInput {
  return { ...Object.fromEntries(header.map(column => [column, ''])) as MatchInput, ...overrides }
}

export const oddsFields = markets.map(market => ({ ...market, field: columns[market.id] }))

export function parseMatch(input: MatchInput): Match {
  const country = input.paese.trim()
  const league = input.campionato.trim()
  const home = input.casa.trim()
  const away = input.trasferta.trim()
  const kickoff = parseKickoff(input.data_ora.trim())
  if (!country || !league || !home || !away) throw new Error('Compila paese, campionato e squadre.')
  if (home.toLocaleLowerCase('it-IT') === away.toLocaleLowerCase('it-IT')) throw new Error('Le squadre devono essere diverse.')
  if (!kickoff) throw new Error('Data o orario non valido. Usa il formato ISO, per esempio 2026-12-10T20:45+01:00.')

  const odds: Match['odds'] = {}
  for (const { id, title, field } of oddsFields) {
    if (!input[field].trim()) continue
    const oddsValue = parseDecimal(input[field])
    if (oddsValue === undefined || oddsValue <= 1) throw new Error(`La quota ${title} deve essere maggiore di 1.`)
    odds[id] = oddsValue
  }
  const goals = [input.gol_casa.trim(), input.gol_trasferta.trim()]
  let score: Score | undefined
  if (goals.some(Boolean)) {
    if (!goals.every(goal => /^\d{1,2}$/.test(goal))) throw new Error('Inserisci entrambi i gol come interi da 0 a 99.')
    score = [Number(goals[0]), Number(goals[1])]
  }
  const rawOddsAt = input.quote_rilevate_il.trim()
  const oddsAt = rawOddsAt ? parseKickoff(rawOddsAt) : undefined
  if (rawOddsAt && (!oddsAt || !recordedBeforeKickoff(oddsAt, kickoff))) {
    throw new Error('La rilevazione delle quote deve precedere il calcio d’inizio. Se manca l’ora, indica un giorno precedente.')
  }

  const identity = { kickoff, country, league, home, away }
  return { ...identity, id: matchId(identity), odds, oddsAt, score, source: input.fonte.trim() || 'Inserimento manuale' }
}

function splitCsv(text: string, separator: string) {
  const records: { cells: string[]; line: number }[] = []
  let cells: string[] = []
  let cell = ''
  let insideQuotes = false
  let afterQuote = false
  let line = 1
  let rowStart = 1
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (insideQuotes) {
      if (character === '"' && text[index + 1] === '"') {
        cell += '"'
        index += 1
      } else if (character === '"') {
        insideQuotes = false
        afterQuote = true
      } else {
        cell += character
        if (character === '\n') line += 1
      }
      continue
    }
    if (character === separator) {
      cells.push(cell.trim())
      cell = ''
      afterQuote = false
    } else if (character === '\n' || character === '\r') {
      cells.push(cell.trim())
      if (cells.some(Boolean)) records.push({ cells, line: rowStart })
      if (character === '\r' && text[index + 1] === '\n') index += 1
      cells = []
      cell = ''
      afterQuote = false
      line += 1
      rowStart = line
    } else if (afterQuote) {
      if (character !== ' ' && character !== '\t') throw new Error(`Riga ${line}: testo dopo il campo tra virgolette.`)
    } else if (character === '"' && !cell.trim()) {
      insideQuotes = true
      cell = ''
    } else {
      cell += character
    }
  }
  if (insideQuotes) throw new Error(`Riga ${rowStart}: virgolette del CSV non chiuse.`)
  cells.push(cell.trim())
  if (cells.some(Boolean)) records.push({ cells, line: rowStart })
  return records
}

function footballDate(input: string) {
  if (validDate(input)) return input
  const parts = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(input)
  if (!parts) return input
  const [, day, month, rawYear] = parts
  const year = rawYear.length === 4 ? rawYear : `${Number(rawYear) >= 70 ? '19' : '20'}${rawYear}`
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
}

export function previewCsv(input: string, country = '', league = '') {
  const text = input.replace(/^\uFEFF/, '').trim()
  const firstLine = text.split(/[\r\n]/, 1)[0]
  const separator = firstLine.includes(';') ? ';' : firstLine.includes('\t') ? '\t' : ','
  const [head, ...rows] = splitCsv(text, separator)
  if (!head || !rows.length) throw new Error('Il CSV non contiene partite.')
  const keys = head.cells.map(cell => cell.toLowerCase())
  const nativeFormat = ['data_ora', 'casa', 'trasferta'].every(key => keys.includes(key))
  const footballFormat = keys.includes('date') && (['hometeam', 'awayteam'].every(key => keys.includes(key))
    || ['home', 'away'].every(key => keys.includes(key)))
  if (!nativeFormat && !footballFormat) throw new Error('Intestazioni non riconosciute. Scarica il modello CSV.')
  const errors: string[] = []
  const matches = new Map<string, Match>()
  let rejected = 0
  let duplicates = 0
  for (const row of rows) {
    const values = Object.fromEntries(keys.map((key, index) => [key, row.cells[index] ?? '']))
    const leagueCode = values.div ?? ''
    const knownCompetition = footballDivisions[leagueCode]
    try {
      const match = parseMatch(nativeFormat ? matchInput({
        ...values, paese: values.paese || country, campionato: values.campionato || league,
        fonte: values.fonte || 'CSV personale',
      }) : matchInput({
        data_ora: footballDate(values.date), casa: values.hometeam || values.home, trasferta: values.awayteam || values.away,
        paese: country || values.country || knownCompetition?.[0] || '',
        campionato: league || values.league || knownCompetition?.[1] || leagueCode || '',
        gol_casa: values.fthg || values.hg || '', gol_trasferta: values.ftag || values.ag || '',
        quota_1: values.avgh || '', quota_x: values.avgd || '', quota_2: values.avga || '',
        quota_under_25: values['avg<2.5'] || '', quota_over_25: values['avg>2.5'] || '',
        fonte: 'Football-Data.co.uk · Medie pre-chiusura',
      }))
      if (matches.has(match.id)) duplicates += 1
      matches.set(match.id, match)
    } catch (error) {
      rejected += 1
      if (errors.length < 5) errors.push(`Riga ${row.line} · ${(error as Error).message}`)
    }
  }
  return { matches: [...matches.values()], errors, rejected, duplicates }
}

const footballDivisions: Record<string, [string, string]> = {
  I1: ['Italia', 'Serie A'], I2: ['Italia', 'Serie B'], E0: ['Inghilterra', 'Premier League'],
  E1: ['Inghilterra', 'Championship'], SP1: ['Spagna', 'La Liga'], SP2: ['Spagna', 'Segunda División'],
  D1: ['Germania', 'Bundesliga'], D2: ['Germania', '2. Bundesliga'], F1: ['Francia', 'Ligue 1'],
  F2: ['Francia', 'Ligue 2'], P1: ['Portogallo', 'Primeira Liga'], N1: ['Paesi Bassi', 'Eredivisie'],
  B1: ['Belgio', 'Pro League'], T1: ['Turchia', 'Süper Lig'], G1: ['Grecia', 'Super League'],
  SC0: ['Scozia', 'Premiership'],
}

export function inputFromMatch(match: Match): MatchInput {
  return matchInput({
    data_ora: match.kickoff, paese: match.country, campionato: match.league, casa: match.home,
    trasferta: match.away, fonte: match.source, quote_rilevate_il: match.oddsAt ?? '',
    gol_casa: match.score?.[0].toString() ?? '', gol_trasferta: match.score?.[1].toString() ?? '',
    ...Object.fromEntries(oddsFields.map(({ id, field }) => [field, match.odds[id]?.toString() ?? ''])),
  })
}

export function exportCsv(matches: Match[]) {
  const lines = matches.map(match => {
    const input = inputFromMatch(match)
    return header.map(key => {
      const value = /^[=+@\-\t\r\n＝＋－＠]/.test(input[key]) ? `'${input[key]}` : input[key]
      return `"${value.replaceAll('"', '""')}"`
    }).join(';')
  })
  return `\uFEFF${[header.join(';'), ...lines].join('\r\n')}\r\n`
}
