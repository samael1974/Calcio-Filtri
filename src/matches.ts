export const markets = [
  { id: 'home', title: '1', name: '1 · Vittoria casa' },
  { id: 'draw', title: 'X', name: 'X · Pareggio' },
  { id: 'away', title: '2', name: '2 · Vittoria trasferta' },
  { id: 'noDraw', title: '12', name: '12 · Casa o trasferta' },
  { id: 'btts', title: 'Gol', name: 'Gol · Entrambe segnano' },
  { id: 'noBtts', title: 'No Gol', name: 'No Gol · Almeno una a zero' },
  { id: 'under25', title: 'Under 2,5', name: 'Under 2,5 · Fino a due gol' },
  { id: 'over25', title: 'Over 2,5', name: 'Over 2,5 · Almeno tre gol' },
] as const

export type Market = (typeof markets)[number]['id']
export type Odds = Partial<Record<Market, number>>
export type Score = [number, number]
export type Metric = 'odds' | 'implied'

export type Match = {
  id: string
  country: string
  league: string
  home: string
  away: string
  kickoff: string
  odds: Odds
  oddsAt?: string
  score?: Score
  source: string
}

export type Rule = { market: Market; min?: number; max?: number }
export type Filters = { metric: Metric; rules: Rule[] }
export type Preset = Filters & { id: string; name: string }
export const emptyFilters: Filters = { metric: 'odds', rules: [] }

const dateFormatter = new Intl.DateTimeFormat('it-IT', { dateStyle: 'medium', timeZone: 'Europe/Rome' })
const timeFormatter = new Intl.DateTimeFormat('it-IT', { timeStyle: 'short', timeZone: 'Europe/Rome' })
const timeline = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function formatDate(kickoff: string) {
  return dateFormatter.format(kickoff.length === 10 ? new Date(`${kickoff}T12:00:00Z`) : new Date(kickoff))
}

export function formatTime(kickoff: string) {
  return kickoff.length === 10 ? 'Orario da definire' : timeFormatter.format(new Date(kickoff))
}

function localDateTime(timestamp: number) {
  return timeline.format(new Date(timestamp)).replace(' ', 'T')
}

export function todayAtRome(timestamp = Date.now()) {
  return localDateTime(timestamp).slice(0, 10)
}

export function fromRomeTime(input: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input)) return undefined
  const nominal = Date.parse(`${input}:00Z`)
  if (!Number.isFinite(nominal)) return undefined
  // Rome uses UTC+1 or UTC+2. The earlier instant disambiguates a repeated autumn hour.
  for (const offset of [2, 1]) {
    const timestamp = nominal - offset * 3_600_000
    if (localDateTime(timestamp) === input) return new Date(timestamp).toISOString()
  }
  return undefined
}

export function editorTime(kickoff: string) {
  return kickoff.length === 10 ? '' : localDateTime(Date.parse(kickoff))
}

export function validDate(value: string) {
  const timestamp = Date.parse(`${value}T00:00:00Z`)
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(timestamp)
    && new Date(timestamp).toISOString().slice(0, 10) === value
}

export function parseKickoff(input: string) {
  if (validDate(input)) return input
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/i.test(input)
    && validDate(input.slice(0, 10))) {
    const timestamp = Date.parse(input)
    if (Number.isFinite(timestamp)) return new Date(timestamp).toISOString()
  }
  return fromRomeTime(input)
}

export function isUpcoming(match: Match, now: number) {
  if (match.score) return false
  return match.kickoff.length === 10
    ? match.kickoff > todayAtRome(now)
    : Date.parse(match.kickoff) > now
}

export function isHistorical(match: Match, now: number) {
  return match.score !== undefined && (match.kickoff.length === 10
    ? match.kickoff <= todayAtRome(now)
    : Date.parse(match.kickoff) < now)
}

export function recordedBeforeKickoff(oddsAt: string, kickoff: string) {
  return oddsAt.length > 10 && (kickoff.length === 10
    ? todayAtRome(Date.parse(oddsAt)) < kickoff
    : Date.parse(oddsAt) < Date.parse(kickoff))
}

export function parseDecimal(input: string) {
  const trimmed = input.trim().replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return undefined
  const value = Number(trimmed)
  return Number.isFinite(value) ? value : undefined
}

export function metricValue(match: Match, market: Market, metric: Metric) {
  const odds = match.odds[market]
  return odds === undefined || metric === 'odds' ? odds : Math.round(10000 / odds) / 100
}

export function filterMatches(matches: Match[], filters: Filters) {
  let missing = 0
  const active = filters.rules.filter(rule => rule.min !== undefined || rule.max !== undefined)
  const selected = matches.filter(match => {
    const evaluations = active.map(rule => ({ rule, value: metricValue(match, rule.market, filters.metric) }))
    const outsideRange = evaluations.some(({ rule, value }) => value !== undefined
      && (value < (rule.min ?? -Infinity) || value > (rule.max ?? Infinity)))
    if (outsideRange) return false
    if (evaluations.some(({ value }) => value === undefined)) {
      missing += 1
      return false
    }
    return true
  })
  return { selected, missing }
}

export function marketWon([home, away]: Score, market: Market) {
  switch (market) {
    case 'home': return home > away
    case 'draw': return home === away
    case 'away': return home < away
    case 'noDraw': return home !== away
    case 'btts': return home > 0 && away > 0
    case 'noBtts': return home === 0 || away === 0
    case 'under25': return home + away <= 2
    case 'over25': return home + away >= 3
  }
}

export function matchId(match: Pick<Match, 'kickoff' | 'home' | 'away' | 'league' | 'country'>) {
  return JSON.stringify([match.kickoff, match.country, match.league, match.home, match.away]
    .map(value => value.trim().normalize('NFC').toLocaleLowerCase('it-IT')))
}

export function mergeMatches(previous: Match[], imported: Match[]) {
  const merged = new Map(previous.map(match => [match.id, match]))
  for (const match of imported) merged.set(match.id, match)
  return Array.from(merged.values())
}
