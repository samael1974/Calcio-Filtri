# Calcio Filtri

Web app in italiano per filtrare partite pre-partita e confrontare una regola con i risultati storici. Usa React, TypeScript e Vite. La schermata iniziale contiene partite, quote e risultati simulati.

## Avvio in Windows con PowerShell

Apri la cartella `calcio-filtri` che contiene `package.json`. Servono Node.js 24 e npm.

```powershell
npm ci
npm run dev
```

Apri l’indirizzo indicato da Vite. Da **Dati** puoi passare all’archivio personale, inserire una partita, scaricare il modello CSV o importare un CSV già compilato. Da **Partite** puoi salvare le combinazioni di soglie. Da **Test storico** imposti l’intervallo di date e l’esito da misurare.

I dati e le combinazioni salvate sono locali al browser e all’indirizzo dell’app. Esporta le partite in CSV prima di cambiare dispositivo, browser o indirizzo. I dati immessi nella demo HTML, in locale e sul sito Cloudflare appartengono ad archivi diversi. Il file HTML di prova funziona anche senza npm.

## Come funzionano i filtri

- **1**, **X**, **2** sono vittoria di casa, pareggio e vittoria in trasferta. **12** indica vittoria di una delle due squadre. Per filtrare 12 inserisci la sua quota specifica.
- **Gol** richiede almeno una rete per squadra. **No Gol** richiede almeno una squadra a zero. **Under 2,5** include fino a due gol. **Over 2,5** include almeno tre gol. Usa i punteggi a fine tempo regolamentare.
- I limiti sono inclusivi. Una partita rientra se rispetta tutte le soglie attive. I limiti vuoti lasciano quel lato dell’intervallo libero. Una quota necessaria e assente esclude la partita.
- La probabilità implicita è `100 / quota` arrotondata a due decimali. Riflette la quota, margine compreso. Il test mostra la frequenza osservata, il numero di partite e gli esiti centrati. L’esito da misurare può differire dai mercati usati per filtrare.
- Confronta periodi distinti se provi molte soglie. Le combinazioni scelte dopo aver visto i risultati possono sembrare migliori proprio sullo storico usato per sceglierle.

## Importazione

Il modello in **Dati → Modello CSV** si apre in Excel o Calc. Accetta CSV UTF-8 con virgola, punto e virgola o tabulazioni. Per usare i decimali con virgola, usa il punto e virgola come separatore. Compila `data_ora`, `paese`, `campionato`, `casa` e `trasferta`. I nomi di paesi e campionati sono liberi.

- Usa una data come `2026-12-10` se l’ora è da definire, un orario italiano come `2026-12-10T20:45` oppure un timestamp con offset come `2026-12-10T20:45+01:00`. Una partita senza orario appare tra le future fino al giorno precedente. Se vuoi vederla pre-partita il giorno stesso, inserisci l’orario. Per ore locali ambigue al cambio d’ora, inserisci l’offset esplicito.
- Le quote sono decimali maggiori di 1. Inserisci `gol_casa` e `gol_trasferta` insieme solo a partita conclusa. `fonte` e `quote_rilevate_il` sono facoltative. Se fornisci l’orario di rilevazione delle quote, deve precedere il calcio d’inizio. Per una partita senza orario, indica una rilevazione di un giorno precedente.
- L’anteprima mostra quante righe sono valide e segnala eventuali errori prima di confermare. Reimportando lo stesso incontro, identificato da data o orario, paese, campionato e squadre, aggiorni la sua riga. Mantieni gli stessi identificatori per aggiungere il risultato a una partita esistente.
- L’importatore riconosce i principali CSV [Football-Data.co.uk](https://football-data.co.uk/data), espone le medie pre-chiusura quando presenti per 1X2 e Under/Over, e importa il risultato e la data. Vengono lette le colonne `AvgH`, `AvgD`, `AvgA`, `Avg<2.5`, `Avg>2.5`. Il campo ora di questo formato viene ignorato. Usa il modello principale per aggiungere orario e mercati mancanti. Rispetta le condizioni della fonte per l’uso privato.

## Importazione personale da Betfair Exchange Italia

L’importatore Python gira sul tuo PC e genera un CSV di quote **pre-partita**. Legge il migliore prezzo `Best Back` disponibile per 1X2, 12, Gol/No Gol e Under/Over 2,5. Le quote assenti rimangono vuote. Il CSV comprende le sole quote rilevate durante la raccolta, con orario in UTC. Le quote segnalate come ritardate da Betfair vengono etichettate. I nomi e la copertura dipendono dai mercati disponibili sul tuo account.

Usa il tuo `config.json` locale e i certificati già associati al tuo account Betfair. La voce `certs` indica una cartella con un certificato `.crt` e la chiave `.key` corrispondente. Se il percorso è relativo, viene letto a partire dalla cartella che contiene `config.json`. Conserva credenziali, certificati e CSV personali sul PC, fuori dalla cartella pubblicata.

Da PowerShell, nella cartella del progetto:

```powershell
py -m pip install betfairlightweight
py .\tools\importa_betfair.py --config "D:\Betfair\config.json" --giorni 3 --csv "$env:USERPROFILE\Downloads\quote_betfair.csv"
```

Sostituisci `D:\Betfair\config.json` con il percorso effettivo del tuo file. Da **Dati → Scegli CSV** seleziona il file generato e conferma l’importazione. Le quote importate vengono salvate nell’archivio del browser con cui hai aperto l’app. Lo storico dell’app continua a richiedere risultati verificati con un CSV appropriato.

La connessione è di sola lettura. Betfair distingue tra chiavi per test con dati ritardati, chiavi live e licenze di pubblicazione. Questa integrazione riguarda il tuo uso personale. [Accesso API con certificato](https://betfair-developer-docs.atlassian.net/wiki/spaces/1smk3cen4v3lu3yomq5qye0ni/pages/2687915/Non-Interactive+bot+login) · [Licenze Betfair](https://support.developer.betfair.com/hc/en-us/articles/360002464152-Which-API-Licence-Do-I-Require)

## Repository privata su GitHub

Da questa cartella, con GitHub CLI installata:

```powershell
gh auth login --hostname github.com --web
gh auth status
```

Usa il profilo `samael1974`. Se hai scaricato lo ZIP e la cartella non contiene ancora una repository Git, inizializzala:

```powershell
git init -b main
git add .
git commit -m "Prima versione di Calcio Filtri"
```

Se hai scaricato lo ZIP e il repository su GitHub è già privato e vuoto, collegalo e pubblica il codice:

```powershell
git remote add origin https://github.com/samael1974/Calcio-Filtri.git
git push -u origin main
```

Quando il repository contiene già il codice, usa `git clone https://github.com/samael1974/Calcio-Filtri.git` per scaricarlo.

## Cloudflare Workers su webmoka

Per iniziare da GitHub, nel tuo account Cloudflare apri **Workers & Pages → Create application → Import a repository** e seleziona `samael1974/Calcio-Filtri`, ramo `main`. Imposta `npm ci && npm run build` come comando di build e `npx wrangler deploy` come comando di deploy. Se l’app GitHub di Cloudflare chiede accesso, scegli soltanto questo repository. Puoi usare altrimenti `npx wrangler login` e poi `npm run deploy` da PowerShell.

Il progetto ha il sottodominio `workers.dev` e gli URL di anteprima disabilitati nel primo deploy. Nella scheda **Access** del Worker attiva **Protect this Worker behind Access**, seleziona la produzione e limita l’accesso agli indirizzi autorizzati. Dopo aver verificato la policy, imposta `workers_dev` a `true` in `wrangler.jsonc` e pubblica la modifica. Verifica che il Worker chieda l’accesso in una finestra anonima e si apra con l’indirizzo autorizzato. Se il sottodominio account è `webmoka`, il risultato atteso è `https://calcio-filtri.webmoka.workers.dev`.

Documentazione ufficiale [integrazione GitHub](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/github-integration/) · [protezione del Worker](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)

### Aggiornamento automatico facoltativo

Nel Worker imposta il segreto `SYNC_CSV_URL` con l’URL HTTPS finale di un CSV nel formato dell’app, mantenuto da te o da un fornitore che autorizza questa modalità. La fonte deve rispondere direttamente. Imposta il segreto dalla dashboard oppure con `npx wrangler secret put SYNC_CSV_URL`. Nell’app vai su **Dati → Aggiorna ora** per verificare la fonte, poi puoi selezionare **Aggiornamento automatico**. Con l’app aperta, la fonte viene ricontrollata ogni 30 minuti. Il CSV della fonte rappresenta un’istantanea completa e resta in un archivio separato dai tuoi inserimenti. Una riga personale ha la precedenza su una sincronizzata con lo stesso identificativo.

La copertura effettiva dipende dalla fonte. Senza una fonte collegata rimangono disponibili l’inserimento a mano e l’importazione di file. L’app non include un abbonamento dati.

## Verifiche

```powershell
npm run check
npm run build
npx wrangler deploy --dry-run
```
