# Congregation financial health early warning

A prototype that reads the financial returns congregations send in and points out which ones may be heading for trouble, so the Synod can offer support before a crisis. The rules flag; people make the pastoral call.

All data in this repository is made up. The congregations in `page/sample-returns.csv` do not exist. The sample shows that the rules work as written, not how accurate the flags would be for real congregations.

**Do not commit real returns.** `.gitignore` blocks spreadsheet and CSV files other than the sample.

## Run it

You need [Node.js](https://nodejs.org) for the tests and the sample generator, and any simple web server for the page. From this folder:

```
python3 -m http.server 8000 --directory page
```

Then open http://localhost:8000. Opening `index.html` directly will not work, because the page loads the sample file from the server.

```
node --test test_engine.js    # run the tests
node make_sample.js           # rebuild page/sample-returns.csv
```

## What is here

| Path | What it is |
| --- | --- |
| `page/index.html` | The dashboard |
| `page/engine.js` | The warning rules, trend calculation and CSV reader |
| `page/sample-returns.csv` | Made-up returns for 24 congregations, 2019 to 2026 |
| `make_sample.js` | Generates the sample returns |
| `test_engine.js` | Tests for the rules |
| `docs/synod-data-request.md` | What to ask the Synod for |

## How a flag is decided

Each warning sign is mild (1 point) or strong (2 points). The signs cover reserves, repeated shortfalls, offerings, regular givers, ministry costs, reliance on one income source, property costs and late returns. One-off income hiding a shortfall and a sharp drop in ministry costs are also noticed.

- **Talk soon:** 6 points or more, or reserves about to run out, or very thin reserves with repeated shortfalls.
- **Keep watching:** 2 points or more.
- **Too few returns:** fewer than three returns, so no level is given.

The warning levels are starting assumptions, not Synod policy. They can be changed on the page, or in `DEFAULTS` in `page/engine.js`.
