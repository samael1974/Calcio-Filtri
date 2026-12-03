import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { exportCsv, matchInput, parseMatch, previewCsv } from '../src/csv.ts'
import { filterMatches, isHistorical, isUpcoming, marketWon, mergeMatches, parseKickoff } from '../src/matches.ts'
import worker from '../worker/index.ts'

const input = matchInput({ data_ora: '2026-12-10T20:45', paese: 'Italia', campionato: 'Serie A',
  casa: 'Prova "Nera"; FC', trasferta: 'Bologna', quota_1: '2,00', quota_over_25: '1,75' })

void test('CSV con punto e virgola, decimale italiano e campo quotato', () => {
  const match = parseMatch(input)
  assert.deepEqual(previewCsv(exportCsv([match])).matches, [match])
  assert.equal(previewCsv(exportCsv([match, match])).duplicates, 1)
})

void test('Importa i principali CSV storici Football-Data', () => {
  const european = previewCsv('Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,AvgH,Avg>2.5\nI1,15/09/25,A,B,1,1,1.52,2.1')
  assert.equal(european.matches[0].league, 'Serie A')
  assert.deepEqual(european.matches[0].odds, { home: 1.52, over25: 2.1 })
  const worldwide = previewCsv('Country,League,Date,Home,Away,HG,AG,AvgH\nBrazil,Serie A,01/10/2025,A,B,3,2,1.778')
  assert.deepEqual(worldwide.matches[0].score, [3, 2])
  assert.equal(worldwide.matches[0].odds.home, 1.778)
})

void test('Quote pre-partita e risultati completi', () => {
  assert.equal(parseKickoff('2026-12-10T20:45'), '2026-12-10T19:45:00.000Z')
  assert.equal(parseKickoff('2026-02-31T12:00Z'), undefined)
  assert.equal(parseKickoff('2026-03-29T02:30'), undefined)
  assert.throws(() => parseMatch({ ...input, quote_rilevate_il: '2026-12-10T20:45' }), /precedere/)
  assert.throws(() => parseMatch({ ...input, gol_casa: '0' }), /entrambi/)
  const now = Date.parse('2026-12-10T19:30Z')
  assert.ok(isUpcoming(parseMatch(input), now))
  const result = parseMatch({ ...input, gol_casa: '0', gol_trasferta: '0' })
  assert.equal(isHistorical(result, now), false)
  assert.ok(isHistorical(result, now + 86_400_000))
})

void test('Intersezione sui limiti inclusivi ed esclusione delle quote mancanti', () => {
  const match = parseMatch(input)
  assert.deepEqual(filterMatches([match], { metric: 'implied', rules: [{ market: 'home', min: 50, max: 50 }] }).selected, [match])
  assert.deepEqual(filterMatches([match], { metric: 'odds', rules: [{ market: 'home', min: 2 }, { market: 'btts', min: 1.5 }] }),
    { selected: [], missing: 1 })
  assert.deepEqual(filterMatches([match], { metric: 'odds', rules: [{ market: 'home', min: 2.01 }, { market: 'btts', min: 1.5 }] }),
    { selected: [], missing: 0 })
  const finished = parseMatch({ ...input, gol_casa: '1', gol_trasferta: '0' })
  assert.deepEqual(mergeMatches([match], [finished, finished]), [finished])
})

void test('Esiti 1X2, 12, gol e limiti Under/Over', () => {
  assert.ok(marketWon([0, 0], 'draw'))
  assert.ok(!marketWon([0, 0], 'noDraw'))
  assert.ok(marketWon([1, 0], 'home'))
  assert.ok(marketWon([0, 1], 'away'))
  assert.ok(marketWon([0, 1], 'noDraw'))
  assert.ok(marketWon([0, 1], 'noBtts'))
  assert.ok(marketWon([1, 1], 'btts'))
  assert.ok(marketWon([1, 1], 'under25'))
  assert.ok(marketWon([2, 1], 'over25'))
})

void test('Il Worker serve gli asset e abilita la fonte soltanto quando configurata', async () => {
  const env = { ASSETS: { fetch: async () => new Response('app') } }
  assert.equal(await (await worker.fetch(new Request('https://calcio.example/'), env)).text(), 'app')
  const request = new Request('https://calcio.example/api/sync', { method: 'HEAD' })
  assert.equal((await worker.fetch(request, env)).status, 204)
  assert.equal((await worker.fetch(request, { ...env, SYNC_CSV_URL: 'https://feed.example/calcio.csv' })).headers.get('X-Calcio-Sync'), 'ready')
})
