import csv
import unittest
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

from tools.importa_betfair import export_rows, write_csv


COLLECTED_AT = datetime(2026, 12, 3, 12, tzinfo=timezone.utc)


def market(market_id, market_type, names, kickoff='2026-12-03T17:00:00Z'):
    return {
        'marketId': market_id, 'description': {'marketType': market_type},
        'event': {'id': 'e1', 'name': 'Verona v Parma', 'countryCode': 'IT', 'openDate': kickoff},
        'competition': {'name': 'Serie A'},
        'runners': [{'selectionId': i, 'runnerName': name} for i, name in enumerate(names)],
    }


def book(market_id, prices, *, inplay=False, status='OPEN'):
    return {
        'marketId': market_id, 'status': status, 'inplay': inplay, 'isMarketDataDelayed': True,
        'runners': [
            {'selectionId': i, 'status': 'ACTIVE', 'ex': {'availableToBack': [{'price': price}] if price else []}}
            for i, price in enumerate(prices)
        ],
    }


class BetfairExportTest(unittest.TestCase):
    def test_merges_mercati_by_event_for_personal_csv(self):
        catalogue = [
            market('m1', 'MATCH_ODDS', ['Verona', 'Parma', 'The Draw']),
            market('m2', 'DOUBLE_CHANCE', ['Verona or Parma', 'Verona or Draw']),
            market('m3', 'BOTH_TEAMS_TO_SCORE', ['Yes', 'No']),
            market('m4', 'OVER_UNDER_25', ['Under 2.5 Goals', 'Over 2.5 Goals']),
        ]
        books = [book('m1', [3.1, 2.1, 3.2]), book('m2', [1.4, 1.8]), book('m3', [1.82, 2.18]), book('m4', [None, 2.0])]
        rows = export_rows(catalogue, books, COLLECTED_AT)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['data_ora'], '2026-12-03T17:00:00.000Z')
        self.assertNotIn('quota_under_25', rows[0])
        with TemporaryDirectory() as temporary:
            output = Path(temporary) / 'quote.csv'
            write_csv(rows, output)
            with output.open(encoding='utf-8-sig', newline='') as stream:
                row = next(csv.DictReader(stream, delimiter=';'))
        self.assertEqual((row['quota_1'], row['quota_x'], row['quota_2'], row['quota_12']), ('3.1', '3.2', '2.1', '1.4'))
        self.assertEqual((row['quota_gol'], row['quota_no_gol'], row['quota_under_25'], row['quota_over_25']), ('1.82', '2.18', '', '2.0'))
        self.assertIn('ritardato', row['fonte'])

    def test_excludes_live_closed_started_and_unpriced_markets(self):
        fixture = market('m1', 'MATCH_ODDS', ['Verona', 'Parma', 'The Draw'])
        for snapshot in (book('m1', [3.1], inplay=True), book('m1', [3.1], status='SUSPENDED'), book('m1', [None])):
            self.assertEqual(export_rows([fixture], [snapshot], COLLECTED_AT), [])
        started = market('m1', 'MATCH_ODDS', ['Verona', 'Parma', 'The Draw'], kickoff='2026-12-03T12:00:00Z')
        self.assertEqual(export_rows([started], [book('m1', [3.1])], COLLECTED_AT), [])
