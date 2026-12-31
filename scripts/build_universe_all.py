"""data/universe.csv (top 750) + data/universe_ext.csv (other main-board NSE stocks) -> data/universe_all.csv, same columns as universe.csv.
Extra stocks get index = 'ext' and an industry taken from the Yahoo sector saved with their fundamentals (blank becomes 'Other')."""
import json, os
import pandas as pd

core = pd.read_csv("data/universe.csv")
core = core[~core["symbol"].astype(str).str.startswith("DUMMY")]
ext = pd.read_csv("data/universe_ext.csv")
ext = ext[~ext["symbol"].astype(str).str.startswith("DUMMY")]
ext = ext[~ext["symbol"].isin(core["symbol"])].drop_duplicates("symbol")


OLD = dict(pd.read_csv("data/universe_all.csv")[["symbol", "industry"]].dropna().values) if os.path.exists("data/universe_all.csv") else {}


def sector(sym):
    if OLD.get(sym, "Other") != "Other": return OLD[sym]           # keep what is there
    try:
        return (json.load(open(f"data/fundamentals/{sym}.json")).get("info") or {}).get("sector") or "Other"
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
