#!/usr/bin/env python3
"""Scarica le quote pre-partita Betfair Exchange Italia in un CSV personale."""

import argparse
import csv
import json
import math
import re
import sys
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile


MARKET_TYPES = ('MATCH_ODDS', 'DOUBLE_CHANCE', 'BOTH_TEAMS_TO_SCORE', 'OVER_UNDER_25')
COLUMNS = (
    'data_ora', 'paese', 'campionato', 'casa', 'trasferta',
    'quota_1', 'quota_x', 'quota_2', 'quota_12', 'quota_gol', 'quota_no_gol',
    'quota_under_25', 'quota_over_25', 'gol_casa', 'gol_trasferta',
    'fonte', 'quote_rilevate_il',
)


class ImportConfigError(Exception):
    pass


def normalized(text):
    ascii_text = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode()
    return ' '.join(re.findall(r'[a-z0-9]+', ascii_text.lower()))


def parse_time(text):
    if not isinstance(text, str):
        return None
    try:
        parsed = datetime.fromisoformat(text.replace('Z', '+00:00'))
    except ValueError:
        return None
    return parsed.astimezone(timezone.utc) if parsed.tzinfo else None


def format_time(value):
    return value.isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def quote_column(market_type, runner_name, home, away):
    name = normalized(runner_name)
    if market_type == 'MATCH_ODDS':
        return {
            normalized(home): 'quota_1', normalized(away): 'quota_2',
            'the draw': 'quota_x', 'draw': 'quota_x', 'pareggio': 'quota_x',
        }.get(name)
    if market_type == 'DOUBLE_CHANCE':
        teams = {normalized(team) for team in (home, away)}
        named_pair = len(teams) == 2 and set(name.split(' or ')) == teams
        return 'quota_12' if named_pair or name in {'home or away', '1 or 2', '12', '1 2'} else None
    if market_type == 'BOTH_TEAMS_TO_SCORE':
        return {'yes': 'quota_gol', 'si': 'quota_gol', 'no': 'quota_no_gol'}.get(name)
    if market_type == 'OVER_UNDER_25':
        return {
            'under 2 5 goals': 'quota_under_25', 'under 2 5': 'quota_under_25',
            'over 2 5 goals': 'quota_over_25', 'over 2 5': 'quota_over_25',
        }.get(name)
    return None


def best_back(runner):
    offers = runner.get('ex', {}).get('availableToBack', [])
    if runner.get('status') != 'ACTIVE' or not offers:
        return None
    price = offers[0].get('price')
    return price if type(price) in (int, float) and math.isfinite(price) and price > 1 else None


def export_rows(catalogue, books, collected_at):
    books_by_market = {book['marketId']: book for book in books}
    matches = {}
    for market in sorted(catalogue, key=lambda row: (row.get('description') or {}).get('marketType') != 'MATCH_ODDS'):
        event = market.get('event') or {}
        market_type = (market.get('description') or {}).get('marketType')
        book = books_by_market.get(market.get('marketId'))
        teams = re.split(r'\s+v(?:s\.?)?\s+', event.get('name', ''), maxsplit=1, flags=re.IGNORECASE)
        kickoff = parse_time(event.get('openDate')) or parse_time(market.get('marketStartTime'))
        if (market_type not in MARKET_TYPES or len(teams) != 2 or not event.get('id')
                or not kickoff or kickoff <= collected_at or not book
                or book.get('status') != 'OPEN' or book.get('inplay') is not False):
            continue
        home, away = (team.strip() for team in teams)
        if not home or not away or normalized(home) == normalized(away):
            continue
        runner_names = {runner['selectionId']: runner['runnerName'] for runner in market.get('runners', [])}
        competition = (market.get('competition') or {}).get('name') or 'Competizione non indicata'
        country = event.get('countryCode') or 'Paese non indicato'
        row = matches.setdefault(event['id'], {
            'data_ora': format_time(kickoff), 'paese': country, 'campionato': competition,
            'casa': home, 'trasferta': away, 'fonte': 'Betfair Exchange · Best Back',
            'quote_rilevate_il': format_time(collected_at),
        })
        for runner in book.get('runners', []):
            name = runner_names.get(runner.get('selectionId'), '')
            column = quote_column(market_type, name, home, away)
            price = best_back(runner)
            if column and price is not None:
                row.setdefault(column, price)
        if book.get('isMarketDataDelayed') is True:
            row['fonte'] = 'Betfair Exchange · Best Back ritardato'
    priced = [row for row in matches.values() if any(key.startswith('quota_') for key in row)]
    return sorted(priced, key=lambda row: row['data_ora'])


def load_config(path):
    with path.open(encoding='utf-8-sig') as config_file:
        values = json.load(config_file)
    required = ('username', 'password', 'app_key', 'certs')
    if not isinstance(values, dict) or not all(isinstance(values.get(key), str) and values[key].strip() for key in required):
        raise ImportConfigError('Il file config.json deve contenere username, password, app_key e certs.')
    certs = Path(values['certs']).expanduser()
    if not certs.is_absolute():
        certs = path.resolve().parent / certs
    certificate = list(certs.glob('*.crt')) if certs.is_dir() else []
    keys = list(certs.glob('*.key')) if certs.is_dir() else []
    if len(certificate) != 1 or len(keys) != 1:
        raise ImportConfigError('Nella cartella certs indicata in config.json servono un file .crt e la relativa chiave .key.')
    return values, certs


def download_markets(config, certs, days):
    try:
        from betfairlightweight import APIClient, filters
    except ImportError as error:
        raise ImportConfigError('Installa la libreria con py -m pip install betfairlightweight.') from error
    client = APIClient(
        config['username'], config['password'], app_key=config['app_key'],
        certs=str(certs), locale='italy', lightweight=True,
    )
    logged_in = False
    try:
        client.login()
        logged_in = True
        now = datetime.now(timezone.utc)
        catalogue = []
        limited = []
        limit = 100
        for market_type in MARKET_TYPES:
            markets = client.betting.list_market_catalogue(
                filter=filters.market_filter(
                    event_type_ids=['1'], market_type_codes=[market_type],
                    market_start_time=filters.time_range(from_=now, to=now + timedelta(days=days)),
                ),
                market_projection=['EVENT', 'COMPETITION', 'MARKET_START_TIME', 'MARKET_DESCRIPTION', 'RUNNER_DESCRIPTION'],
                max_results=limit, sort='FIRST_TO_START', locale='en',
            )
            catalogue.extend(markets)
            if len(markets) == limit:
                limited.append(market_type)
        ids = list(dict.fromkeys(market['marketId'] for market in catalogue))
        books = []
        for offset in range(0, len(ids), 20):
            books.extend(client.betting.list_market_book(
                market_ids=ids[offset:offset + 20],
                price_projection=filters.price_projection(price_data=['EX_BEST_OFFERS']),
            ))
        if limited:
            print('Raggiunto il limite per alcuni mercati. Riduci il periodo per vedere più risultati relativi ai giorni vicini.', file=sys.stderr)
        return export_rows(catalogue, books, datetime.now(timezone.utc))
    finally:
        if logged_in:
            try:
                client.logout()
            except Exception:
                print('Chiusura della sessione Betfair non confermata.', file=sys.stderr)


def write_csv(rows, target):
    if target.suffix.lower() != '.csv':
        raise ImportConfigError('Usa un file di destinazione con estensione .csv.')
    temporary = None
    try:
        with NamedTemporaryFile('w', encoding='utf-8-sig', newline='', dir=target.parent, delete=False) as stream:
            temporary = Path(stream.name)
            writer = csv.DictWriter(stream, fieldnames=COLUMNS, delimiter=';')
            writer.writeheader()
            for row in rows:
                safe_row = {
                    key: "'" + value if isinstance(value, str) and value.lstrip().startswith(('=', '+', '-', '@')) else value
                    for key, value in row.items()
                }
                writer.writerow(safe_row)
        temporary.replace(target)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--config', type=Path, default=Path('config.json'), help='percorso locale al file delle credenziali')
    parser.add_argument('--giorni', type=int, choices=range(1, 8), default=3, metavar='1–7', help='giorni di partite future')
    parser.add_argument('--csv', type=Path, default=Path('quote_betfair.csv'), help='CSV da importare in Calcio Filtri')
    args = parser.parse_args()
    try:
        config, certs = load_config(args.config)
        rows = download_markets(config, certs, args.giorni)
        if not rows:
            print('Nessuna partita futura con quote disponibili. Il CSV precedente è intatto.', file=sys.stderr)
            return 1
        write_csv(rows, args.csv)
    except (FileNotFoundError, PermissionError):
        print('File non trovato o accesso negato. Verifica config.json, la cartella certs e il percorso del CSV.', file=sys.stderr)
        return 1
    except json.JSONDecodeError:
        print('Il file config.json non è un JSON valido.', file=sys.stderr)
        return 1
    except ImportConfigError as error:
        print(error, file=sys.stderr)
        return 1
    except Exception:
        print('Collegamento non riuscito. Verifica lo stato della tua App Key e del certificato su Betfair.', file=sys.stderr)
        return 1
    print(f'{len(rows)} partite salvate in {args.csv}. Importa il CSV dalla scheda Dati di Calcio Filtri.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
