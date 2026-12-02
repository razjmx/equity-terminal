"""Extended stock list = every NSE main-board listed equity that is NOT already in the core 750 (Nifty 500 + Microcap 250).
Source: NSE's official list of all listed equities (EQUITY_L.csv).
Writes   data/universe_ext.csv  (symbol,company,isin,yahoo,series,listed)   main board, series EQ / BE (and BZ)
         data/universe_sme.csv  (same columns)                                SME platform (series SM / ST), kept for later
         data/universe_ext_log.txt
data/universe.csv (the core 750) is never changed here. If the NSE file cannot be downloaded or has an unexpected size, nothing is changed."""
import io
import sys
from datetime import datetime, timezone

import pandas as pd
import requests

HEADERS = {"User-Agent": "Mozilla/5.0", "Accept": "text/csv,*/*"}
URLS = ["https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv",
        "https://archives.nseindia.com/content/equities/EQUITY_L.csv"]
MAIN = {"EQ", "BE", "BZ"}
SME = {"SM", "ST"}
log = [f"Run (UTC): {datetime.now(timezone.utc):%Y-%m-%d %H:%M}"]


def stop(msg):
    log.append(msg)
    open("data/universe_ext_log.txt", "w").write("\n".join(log) + "\n")
    print("\n".join(log))
    sys.exit(1)


raw = None
for u in URLS:
    try:
        r = requests.get(u, headers=HEADERS, timeout=40)
        if r.status_code == 200 and "SYMBOL" in r.text[:400].upper():
            raw = r.text
            log.append(f"downloaded from {u.split('/')[2]}")
            break
        log.append(f"{u.split('/')[2]}: HTTP {r.status_code}")
    except Exception as e:
        log.append(f"{u.split('/')[2]}: {str(e)[:120]}")
if raw is None:
    stop("EQUITY_L.csv could not be downloaded. Nothing changed.")

df = pd.read_csv(io.StringIO(raw.lstrip("﻿")))
df.columns = [c.strip().upper() for c in df.columns]
need = {"SYMBOL", "NAME OF COMPANY", "SERIES", "ISIN NUMBER"}
if not need.issubset(df.columns):
    stop(f"unexpected columns: {list(df.columns)}. Nothing changed.")
if "DATE OF LISTING" not in df.columns:
    df["DATE OF LISTING"] = ""
df = df.rename(columns={"SYMBOL": "symbol", "NAME OF COMPANY": "company", "SERIES": "series", "ISIN NUMBER": "isin", "DATE OF LISTING": "listed"})
for c in ["symbol", "company", "series", "isin"]:
    df[c] = df[c].astype(str).str.strip()
df["listed"] = pd.to_datetime(df["listed"], errors="coerce", format="mixed").dt.strftime("%Y-%m-%d").fillna("")
df = df[df["symbol"].ne("") & ~df["symbol"].str.startswith("DUMMY")].drop_duplicates("symbol")
log.append(f"NSE list: {len(df)} listed equities")
if not (1500 <= len(df) <= 5000):
    stop(f"unexpected size ({len(df)}). Nothing changed.")

core = set(pd.read_csv("data/universe.csv")["symbol"].astype(str).str.strip())
df["yahoo"] = df["symbol"] + ".NS"
cols = ["symbol", "company", "isin", "yahoo", "series", "listed"]
ext = df[df["series"].isin(MAIN) & ~df["symbol"].isin(core)][cols].sort_values("symbol")
sme = df[df["series"].isin(SME)][cols].sort_values("symbol")
other = df[~df["series"].isin(MAIN | SME) & ~df["symbol"].isin(core)]
log.append(f"core universe: {len(core)}; of those found in NSE list: {len(core & set(df['symbol']))}")
log.append(f"extended main board (new): {len(ext)}  [EQ {(ext.series == 'EQ').sum()}, BE {(ext.series == 'BE').sum()}, BZ {(ext.series == 'BZ').sum()}]")
log.append(f"SME platform: {len(sme)}")
log.append(f"other series (ignored): {len(other)} {sorted(other['series'].unique())[:12]}")
ext.to_csv("data/universe_ext.csv", index=False)
sme.to_csv("data/universe_sme.csv", index=False)
open("data/universe_ext_log.txt", "w").write("\n".join(log) + "\n")
print("\n".join(log))
