import { fromRomeTime, matchId, todayAtRome } from './matches.ts'
import type { Match, Score } from './matches.ts'

const fixtures = [
  ['Inghilterra', 'Premier League', 'Arsenal', 'Brighton', 1.68, 3.90, 4.65, 1.79, 2.00, 2.17, 1.72],
  ['Italia', 'Serie A', 'Atalanta', 'Bologna', 1.92, 3.48, 3.82, 1.74, 2.06, 1.96, 1.89],
  ['Spagna', 'La Liga', 'Athletic Club', 'Real Sociedad', 2.22, 3.21, 3.38, 2.04, 1.79, 1.70, 2.15],
  ['Germania', 'Bundesliga', 'Eintracht Frankfurt', 'Freiburg', 1.98, 3.58, 3.72, 1.66, 2.21, 2.18, 1.68],
  ['Brasile', 'Série A', 'Flamengo', 'Bahia', 1.62, 3.95, 4.80, 1.93, 1.86, 2.01, 1.86],
  ['Giappone', 'J1 League', 'Kashima Antlers', 'Kashiwa Reysol', 2.06, 3.30, 3.65, 2.02, 1.78, 1.74, 2.13],
  ['Francia', 'Ligue 1', 'Lille', 'Lens', 2.04, 3.46, 3.64, 1.86, 1.93, 1.85, 2.01],
  ['Argentina', 'Liga Profesional', 'Racing Club', 'Lanús', 1.84, 3.40, 4.13, 2.11, 1.74, 1.65, 2.28],
] as const

export function demoMatches(now = Date.now()): Match[] {
  const scores: Score[] = [[3, 1], [1, 1], [0, 0], [1, 3], [2, 0], [2, 2], [1, 0], [0, 1]]
  const kickoffTimes = ['15:00', '20:45', '18:30', '20:30', '22:00', '12:00', '21:00', '23:00']
  return [false, true].flatMap(historical => fixtures.map((fixture, index) => {
    const [country, league, home, away, homeOdd, draw, awayOdd, btts, noBtts, under25, over25] = fixture
    const day = todayAtRome(now + (historical ? -10 - index * 6 : 1 + Math.floor(index / 2)) * 86_400_000)
    const kickoff = fromRomeTime(`${day}T${kickoffTimes[index]}`)!
    const identity = { country, league, home, away, kickoff }
    return {
      ...identity, id: matchId(identity),
      odds: { home: homeOdd, draw, away: awayOdd, noDraw: (1.24 + index * 0.02), btts, noBtts, under25, over25 },
      oddsAt: new Date(Date.parse(kickoff) - 3_600_000).toISOString(),
      score: historical ? scores[index] : undefined, source: 'Simulazione',
    }
  }))
}
