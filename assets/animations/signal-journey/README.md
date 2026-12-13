# Homepage trade replays

The homepage loads one same-origin frame at a time. The parent owns example selection, visibility and navigation. Each frame owns one GSAP timeline, its event times and the static reduced-motion transcript. All account actions are inert illustrations. No credentials, data requests or brokerage connections are needed by the frame.

## Source records

| File | Signal | Outcome |
| --- | --- | --- |
| index.html | CRM, Dec 9–10 | TP3 |
| initial-stop.html | AMZN, Dec 9 | Initial stop |
| trailing-stop.html | GOOGL, Dec 1–2 | Trailing stop |
| overnight.html | TSLA, Nov 11–12 | Thursday close |
| thursday.html | AAPL, Nov 11–12 | Thursday close |
| spy-eod.html | SPY, Dec 1 | Session close |

All dates are in 2026 and all clocks use Eastern time. The public closed signal records are in crm-tp3.json and exit-stories.json. Retain the record ID when capturing minute bars for each trading date from the public replay endpoint. Each candles file belongs to one matching ID. The archived META and desk-scene source files are separate historical references.

The earlier five exit examples lacked exit premiums. Their saved captions included unavailable values for both premium and return. The overnight example now shows a recorded Thursday close because the archive had no complete failed-continuation record. Keep the event reason, ticker and dates aligned when selecting replacements.

The stock chart uses completed minute bars and recorded stock updates. Telegram charts aggregate the bars into five-minute buckets after entry. The simulated option position uses only the premium at each alert, rounded to cents. Debits and credits assume one contract at the displayed limit, multiplied by 100 before fees. Percentage changes compare displayed premiums. These simulations do not report customer fills.

## Rebuild and verify

Run from the repository root with Python 3.9 or newer and an installed time zone database.

```sh
python3 -B scripts/build-signal-journey.py
python3 scripts/test-journey-candles.py
node scripts/test-homepage-opening.mjs
node scripts/test-signal-journey.cjs
node scripts/test-journey-exits.cjs
```

Edit device.svg and scripts/journey_screens.py for phone artwork. Rebuild all six HTML files after changing the inputs. Keep the generated files checked in for static deployment. The builder rejects missing prices, mismatched records, invalid chronology and incomplete history at event times.

Browser tests use a running local homepage with the public browser configuration. Set BCS_PREVIEW_URL, BCS_PUPPETEER_PATH, BCS_CHROME_PATH and BCS_JOURNEY_REVIEW_DIR to the preview URL, installed puppeteer-core, Chrome binary and screenshot directory. Exercise backward seeks after every change. A first play alone does not verify the layer visibility on replay.
