# Congregation early warning (prototype)

Reads several years of congregation financial returns and shows which congregations may be heading for trouble, and why, so that Synod staff can offer support early. The page flags; people make the pastoral call.

**All data here is synthetic.** Every congregation name and figure in `page/sample-returns.csv` is invented. Do not commit real returns to this repository. `.gitignore` blocks CSV and Excel files other than the sample.

## Run it

Needs Node 18 or later for the scripts and Python 3 (or any static file server) for the page. There is nothing to install.

    python3 -m http.server 8000 --directory page   # then open http://localhost:8000
    node --test test_engine.js                     # tests for the rules
    node make_sample.js                            # rewrite the synthetic returns

Opening `index.html` straight from disk does not work, because the page fetches the CSV.

## Files

| File | What it is |
|---|---|
| `page/index.html` | The dashboard |
| `page/brand.js`, `page/brand.css` | Synod name, logo path, colours and font. Change these two files to move to another Synod |
| `page/synod-emblem.svg`, `page/synod-logo-white-text.svg` | The official Queensland Synod emblem and logo |
| `page/engine.js` | Warning-sign rules and CSV reader, shared by the page and the tests |
| `page/sample-returns.csv` | 184 synthetic returns, 24 congregations, 2019 to 2026 |
| `make_sample.js` | Generates the synthetic returns from a fixed seed |
| `test_engine.js` | Tests for the rules, the CSV reader and the sample accounts |
| `check_page.js` | Optional browser check: prints results and saves screenshots. Needs a global Playwright install. It has no pass or fail result |
| `docs/synod-data-request.md` | What to ask the Synod for |

## How it flags

Each sign is mild (1 point) or strong (2 points). The levels are assumptions made for this prototype, not Synod policy. They are in `DEFAULTS` in `engine.js` and can be changed on the page.

| Sign | Mild | Strong |
|---|---|---|
| Months of spending held in reserve | below 6 | below 3 |
| Years until reserves run out, at the 3-year average shortfall | below 5 | below 2 |
| Shortfalls over 2% of spending in the last 3 returns | 2 | 3 |
| Offerings falling a year, after 3% for rising costs | 4% | 8% |
| Regular givers falling a year | 5% | 10% |
| Ministry costs paid by offerings | below 90% | below 60% |
| Regular income from property or from grants | 45% | 65% |
| Spending on property | 35% | 50% |
| Return late | 60 days | 180 days |
| Latest return missing | 1 year | 2 or more years |
| One-off income hides a shortfall | yes | |
| Ministry costs drop by more than 40% | yes | |

- **Talk soon:** 6 points or more, or a strong "years until reserves run out", or strong thin reserves with repeated shortfalls.
- **Keep watching:** 2 points or more.
- **Too few returns:** fewer than 3, so no judgement is made.

Trends use the median of all pairwise growth rates over the last 5 returns, so one odd year does not create a trend.

## Synod look

The page is for the Uniting Church in Australia, Queensland Synod. It stays white in light and dark mode. White, red `#EF3E42`, navy `#003B5C`, the other secondary colours and Calibri come from the Synod's [Brand Protocols](https://hub.ucaqld.com.au/wp-content/uploads/The_Uniting_Church_in_Australia_Queensland_Synod_Brand_Protocols.pdf), which carry no version date. They were checked against ucaqld.com.au on 24 December 2026: the logo red and navy match, and the soft blue and cream panels, rounded corners and pill buttons follow the website. Income lines use a darker step of the brand blue so they stay readable on white.

The emblem and the logo come from ucaqld.com.au with the artwork unaltered. The project file store may add hidden provenance metadata to these files, which does not affect how they look. The only logo file found there has white lettering, so it sits on the navy footer, and the emblem is used on the white header. Arpit confirmed on 24 December 2026 that the Synod has given permission to use them. They belong to the Uniting Church, so do not reuse them elsewhere, redraw them, recolour them or stretch them. Keep the "Prototype only" notice until the Synod adopts the page.

## Limits

- Not tested against real congregations, so its accuracy is unknown.
- Fixed rules, not a trained model. A model would need past returns with known outcomes.
- Loans, unpaid bills and property values are not looked at.
- Decisions recorded on the page are saved in one browser only.

## Sources behind the signs

- [Stewardship: going concern warning signs for churches](https://www.stewardship.org.uk/blogs/going-concern-what-it-and-how-churches-can-look-out-warning-signs)
- [ACNC: charity reserves](https://www.acnc.gov.au/tools/guides/charity-reserves-financial-stability-and-sustainability)
- [Church Law & Tax: five cash flow ratios](https://www.churchlawandtax.com/web/2015/january/5-cash-flow-ratios-and-measures-your-church-must-monitor.html)
