import json

import pandas as pd

try:
    ACT = json.load(open("data/corp_actions.json"))
except Exception:
    ACT = {}
CLEAN_TOL = 0.12   # a recorded split or bonus may share its day with a real price move of up to this size


def repair(sym, df):
    """Fixes for what Yahoo sometimes returns.
    1) Stale fill rows (open=high=low=close, volume 0) and weekend rows are dropped.
    2) A split or bonus that Yahoo left out of the older prices shows as one big one-day drop. When that drop matches a split or
       bonus in NSE's record (data/corp_actions.json; same-day split + bonus multiply) with an ex-date within 30 days before to
       400 days after the drop, every older price is divided by that factor and the volume multiplied, so the chart has no gap.
       A drop with no matching record (a demerger, a crash, a circuit-limit run) is left alone."""
    if df is None or len(df) < 3:
        return df
    df = df.copy()
    df = df[df.index.dayofweek < 5]      # Yahoo's Saturday / Sunday rows (Diwali sessions) carry doubled prices
    if sym not in ("NIFTY50", "NIFTY500"):   # a flat row with no volume is a stale fill, not a trade
        df = df[~((df["Volume"] == 0) & (df["Open"] == df["High"]) & (df["High"] == df["Low"]) & (df["Low"] == df["Close"]))]
    if len(df) < 3:
        return df
    acts = [a for a in (ACT.get(sym) or {}).get("a", []) if a.get("t") in ("split", "bonus") and (a.get("f") or 0) > 1]
    if not acts:
        return df
    groups = {}
    for a in acts:
        groups[a["d"]] = groups.get(a["d"], 1.0) * float(a["f"])
    used = set()
    close = df["Close"]
    for k in range(1, len(df)):
        prev, cur = close.iloc[k - 1], close.iloc[k]
        if not (prev > 0 and cur > 0) or prev / cur < 1.3:
            continue
        r, jd = prev / cur, df.index[k]
        best = None
        for ed, f in groups.items():
            if ed in used:
                continue
            gap = (pd.Timestamp(ed) - jd).days
            first = k <= 5   # the listing day is sometimes left unadjusted for a bonus years later: accept an exact match at any later date
            if ((-30 <= gap <= 400 and abs(r / f - 1) <= CLEAN_TOL) or (first and gap >= -30 and abs(r / f - 1) <= 0.03)) and (best is None or abs(r / f - 1) < abs(r / best[1] - 1)):
                best = (ed, f)
        if best:
            used.add(best[0])
            f = best[1]
            old = df.index < jd
            for c in ("Open", "High", "Low", "Close"):
                df.loc[old, c] = (df.loc[old, c] / f).round(2)
            df.loc[old, "Volume"] = (df.loc[old, "Volume"] * f).round().astype("int64")
            close = df["Close"]
            print(f"  repaired {sym}: older prices divided by {f:g} before {jd.date()} (record ex-date {best[0]})", flush=True)
    return df
