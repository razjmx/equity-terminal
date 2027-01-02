"""Fill days that Yahoo has not sent yet from NSE's own end-of-day files.

Between midnight and the next market open (India time) Yahoo leaves the day that has just ended out of its daily history. GitHub often starts the evening
refresh hours late, so without this the site would be one trading day behind until the next run.
Stocks: sec_bhavdata_full (the days already in data/nse_bhav.json, plus a download of newer ones). Indices: ind_close_all. Nothing here writes data files.
A day Yahoo does have is never changed. Sensex is a BSE index, so NSE's files cannot fill it."""
import csv, datetime, io, json, os, time

import pandas as pd

import fetch_nse_bhav as B
import fetch_nse_indices as I

INDEX = {"NIFTY50": "nifty 50", "NIFTY500": "nifty 500", "BANKNIFTY": "nifty bank", "NIFTYMID150": "nifty midcap 150", "NIFTYSML250": "nifty smallcap 250"}
MAX_MOVE = 0.35            # a bigger step from the day before is left for Yahoo: it can be a split that the older prices are not restated for yet
try: ACT = json.load(open("data/corp_actions.json"))
except Exception: ACT = {}
_days = _idx = None


def recent(n=5):
    t = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=5, minutes=30)).date()
    return [d for d in (t - datetime.timedelta(days=i) for i in range(n + 2)) if d.weekday() < 5]


def days(log=print):
    """{date: {symbol: {o,h,l,c,v}}} for the last 30 or so trading days"""
    global _days
    if _days is not None: return _days
    _days = {}
    try:
        for s, e in json.load(open("data/nse_bhav.json"))["stocks"].items():
            for i, d in enumerate(e["d"]): _days.setdefault(d, {})[s] = {k: e[k][i] for k in "ohlcv"}
    except Exception as e: log(f"nse_bhav.json not read: {e!r}")
    errs = []
    try: new = [v["n"] for v in json.load(open("data/symbol_changes.json")).values() if v["d"] >= (datetime.date.today() - datetime.timedelta(days=40)).isoformat()]
    except Exception: new = []
    new += ["EMBASSY"]                          # REITs: read the last days again when the saved days do not have them yet
    for d in recent():
        k = d.isoformat()
        if k in _days and all(s in _days[k] for s in new): continue        # a day saved before a stock changed its symbol does not have the new one
        t = B.download(d, errs); time.sleep(1.5)
        if t:
            day, rows = B.parse_bhav(t)
            if day and len(rows) > 1000: _days[day] = {**_days.get(day, {}), **rows}
    log(f"NSE closing prices: newest day {max(_days) if _days else None}; {'; '.join(errs)[:300]}")
    return _days


def index_days(log=print):
    """{date: {index name: {o,h,l,c}}} for the last few trading days"""
    global _idx
    if _idx is not None: return _idx
    _idx = {}; errs = []
    for d in recent():
        t = I.download(d, errs); time.sleep(1)
        if not t: continue
        day, _ = I.parse(t)
        if not day: continue
        for row in csv.DictReader(io.StringIO(t)):
            r = {(k or "").strip().lower(): (v or "").strip() for k, v in row.items()}
            v = {k: I.num(r.get(n + " index value")) for k, n in (("o", "open"), ("h", "high"), ("l", "low"), ("c", "closing"))}
            if v["c"]: _idx.setdefault(day, {})[I.norm(r.get("index name"))] = {k: (x or v["c"]) for k, x in v.items()} | {"v": 0}
    log(f"NSE index closes: newest day {max(_idx) if _idx else None}; {'; '.join(errs)[:300]}")
    return _idx


def fill(sym, df, log=print):
    """df indexed by date with Open, High, Low, Close, Volume -> (the same with missing days added, dates added)"""
    if df is None or len(df) < 1: return df, []
    ix = sym in INDEX; D = index_days(log) if ix else days(log); key = INDEX.get(sym, sym)
    have = {d.strftime("%Y-%m-%d") for d in df.index[-60:]}; first = df.index[0].strftime("%Y-%m-%d"); add = {}
    ex = [a.get("d", "") for a in (ACT.get(sym) or {}).get("a", [])]
    for d in sorted(D):                        # a new listing for which Yahoo sends only the latest day also gets its earlier days from here
        r = D[d].get(key)
        if d in have or (d <= first and len(df) >= 40) or not r or not r.get("c") or any(x >= d for x in ex): continue        # before or on the day of a split or bonus: prices are on another basis
        p = df["Close"][df.index < d]
        p = max([x for x in add if x < d] + [p.index[-1].strftime("%Y-%m-%d")]) if len(p) else None
        prev = add[p][3] if p in add else float(df["Close"][df.index == p].iloc[-1]) if p else None
        if prev and abs(r["c"] / prev - 1) > MAX_MOVE: continue
        add[d] = [r.get("o") or r["c"], r.get("h") or r["c"], r.get("l") or r["c"], r["c"], int(r.get("v") or 0)]
    if not add: return df, []
    n = pd.DataFrame.from_dict(add, orient="index", columns=["Open", "High", "Low", "Close", "Volume"]); n.index = pd.to_datetime(n.index)
    out = pd.concat([df[["Open", "High", "Low", "Close", "Volume"]], n]).sort_index(); out.index.name = "Date"
    out["Volume"] = out["Volume"].fillna(0).astype("int64")
    return out, sorted(add)
