"""Fetch DOSM datasets and consolidate into a single JSON for the web app.

Datasets used (all CC-BY-4.0, source: Department of Statistics Malaysia):
  - cpi_2d              : Monthly CPI by COICOP division (inflation)
  - lfs_month           : Monthly principal Labour Force statistics
  - gdp_qtr_real_supply : Quarterly real GDP by economic sector
  - population_state    : Annual population by state, age, sex, ethnicity (we aggregate national/total)
"""
import json
import pandas as pd
from pathlib import Path

OUT = Path(__file__).parent / "data" / "dataset.json"
OUT.parent.mkdir(parents=True, exist_ok=True)

URLS = {
    "cpi":  "https://storage.dosm.gov.my/cpi/cpi_2d.parquet",
    "lfs":  "https://storage.dosm.gov.my/labour/lfs_month.parquet",
    "gdp":  "https://storage.dosm.gov.my/gdp/gdp_qtr_real_supply.parquet",
    "pop":  "https://storage.dosm.gov.my/population/population_malaysia.parquet",
}

def load(name):
    print(f"  fetching {name} ...")
    df = pd.read_parquet(URLS[name])
    if "date" in df.columns:
        df["date"] = pd.to_datetime(df["date"])
    return df

print("Downloading datasets ...")
cpi = load("cpi")
lfs = load("lfs")
gdp = load("gdp")
pop = load("pop")

# ---- CPI: pivot divisions wide; add YoY inflation for "overall" ----
cpi_overall = cpi[cpi["division"] == "overall"].sort_values("date").copy()
cpi_overall["inflation_yoy"] = cpi_overall["index"].pct_change(12) * 100

cpi_wide = cpi.pivot_table(index="date", columns="division", values="index").sort_index()
cpi_wide.columns = [f"cpi_{c}" for c in cpi_wide.columns]
cpi_wide = cpi_wide.reset_index()

# ---- LFS: keep monthly principal indicators ----
lfs = lfs.sort_values("date").copy()

# ---- GDP: split abs vs growth, keep all sectors ----
gdp_abs = gdp[gdp["series"] == "abs"].pivot_table(index="date", columns="sector", values="value").sort_index()
gdp_abs.columns = [f"gdp_abs_{c}" for c in gdp_abs.columns]
gdp_abs = gdp_abs.reset_index()

gdp_growth = gdp[gdp["series"] == "growth_yoy"].pivot_table(index="date", columns="sector", values="value").sort_index()
gdp_growth.columns = [f"gdp_growth_{c}" for c in gdp_growth.columns]
gdp_growth = gdp_growth.reset_index()

# ---- Population: keep overall (sex=both, age=overall, ethnicity=overall) ----
print("pop columns:", pop.columns.tolist())
print(pop.head())
mask = (pop.get("sex", "both") == "both") & (pop.get("age", "overall") == "overall") & (pop.get("ethnicity", "overall") == "overall")
pop_overall = pop[mask].sort_values("date").copy() if mask.any() else pop.sort_values("date").copy()

def to_records(df):
    out = df.copy()
    if "date" in out.columns:
        out["date"] = out["date"].dt.strftime("%Y-%m-%d")
    # Convert NaN -> None for clean JSON
    return json.loads(out.to_json(orient="records"))

payload = {
    "meta": {
        "source": "Department of Statistics Malaysia (DOSM) - open.dosm.gov.my",
        "license": "CC BY 4.0",
        "datasets": {
            "cpi":        {"id": "cpi_headline (cpi_2d)", "url": URLS["cpi"], "freq": "monthly"},
            "lfs":        {"id": "lfs_month",             "url": URLS["lfs"], "freq": "monthly"},
            "gdp":        {"id": "gdp_qtr_real_supply",   "url": URLS["gdp"], "freq": "quarterly"},
            "population": {"id": "population_malaysia",   "url": URLS["pop"], "freq": "annual"},
        },
        "generated_at": pd.Timestamp.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
    },
    "cpi_overall":  to_records(cpi_overall[["date", "index", "inflation_yoy"]]),
    "cpi_divisions": to_records(cpi_wide),
    "lfs":          to_records(lfs),
    "gdp_abs":      to_records(gdp_abs),
    "gdp_growth":   to_records(gdp_growth),
    "population":   to_records(pop_overall),
}

OUT.write_text(json.dumps(payload), encoding="utf-8")
size_kb = OUT.stat().st_size / 1024
print(f"\nWrote {OUT}  ({size_kb:,.1f} KB)")
print("Row counts:",
      "cpi_overall=", len(payload["cpi_overall"]),
      "cpi_divisions=", len(payload["cpi_divisions"]),
      "lfs=", len(payload["lfs"]),
      "gdp_abs=", len(payload["gdp_abs"]),
      "gdp_growth=", len(payload["gdp_growth"]),
      "population=", len(payload["population"]))
