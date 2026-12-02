"""data/universe.csv (top 750) + data/universe_ext.csv (other main-board NSE stocks) -> data/universe_all.csv, same columns as universe.csv.
Extra stocks get index = 'ext' and an industry taken from the Yahoo sector saved in data/ext/SYM.json (blank becomes 'Other')."""
import json, os
import pandas as pd

core = pd.read_csv("data/universe.csv")
core = core[~core["symbol"].astype(str).str.startswith("DUMMY")]
ext = pd.read_csv("data/universe_ext.csv")
ext = ext[~ext["symbol"].astype(str).str.startswith("DUMMY")]
ext = ext[~ext["symbol"].isin(core["symbol"])].drop_duplicates("symbol")


def sector(sym):
    try:
        d = json.load(open(f"data/ext/{sym}.json"))
        return (d.get("info") or {}).get("sector") or "Other"
    except Exception:
        return "Other"


ext = ext.assign(industry=[sector(s) for s in ext["symbol"]], index="ext")
cols = list(core.columns)
for c in cols:
    if c not in ext.columns:
        ext[c] = ""
out = pd.concat([core[cols], ext[cols]], ignore_index=True)
out.to_csv("data/universe_all.csv", index=False)
print(f"universe_all.csv: {len(out)} stocks ({len(core)} core + {len(ext)} extra)")
print(ext["industry"].value_counts().head(12).to_string())
