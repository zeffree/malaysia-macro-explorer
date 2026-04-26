# Malaysia Macro Explorer

An interactive, browser-only website that visualizes correlations between Malaysia's
key macroeconomic indicators using open data from the
[Department of Statistics Malaysia (DOSM)](https://open.dosm.gov.my/data-catalogue).

![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
![Data: CC BY 4.0](https://img.shields.io/badge/Data-CC%20BY%204.0-green.svg)

## What it does

Combines four DOSM datasets onto a single monthly timeline so you can explore how
inflation, jobs, growth and demography move together:

| Dataset | Frequency | Indicators |
|---|---|---|
| `cpi_2d` — CPI by COICOP division | Monthly | Headline inflation + 13 sub-components |
| `lfs_month` — Labour Force Survey | Monthly | Unemployment, participation, employment |
| `gdp_qtr_real_supply` — Real GDP by sector | Quarterly | 5 sectors + overall, levels & YoY growth |
| `population_malaysia` | Annual | National population |

## Features

- 📊 **Dual-axis time-series explorer** — pick any two of ~25 indicators, pan/zoom, date filter
- 🔬 **Live scatter + Pearson correlation** — best-fit line and strength interpretation
- 🟦🟪 **Correlation heatmap** — 11×11 matrix; click any cell to load that pair into the explorer
- 🛒 **CPI breakdown** — toggle any of the 13 COICOP divisions
- 🏭 **GDP sector view** — quarterly YoY growth for all five sectors
- 🌗 Dark / light theme

All computation happens in the browser — no backend required.

## Run locally

```bash
# 1. (optional) refresh the consolidated dataset
pip install pandas pyarrow fastparquet
python fetch_data.py

# 2. serve the static site
python -m http.server 8000
# then open http://localhost:8000
```

## Deploy to GitHub Pages

Settings → Pages → Source: `Deploy from a branch` → Branch: `main` / `/ (root)` → Save.

## Project layout

```
.
├── index.html        # markup & layout
├── styles.css        # theming + responsive layout
├── app.js            # all interactivity, charts, correlation math
├── fetch_data.py     # one-shot data refresh script
└── data/dataset.json # consolidated payload (~150 KB)
```

## Data license

Source datasets are provided by the Department of Statistics Malaysia under the
[Creative Commons Attribution 4.0 International License (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).

## Code license

MIT — see [LICENSE](LICENSE).
