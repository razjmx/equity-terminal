"""Stages, fresh breakouts and sector rotation, from our own price files. Runs each evening after compute_rs.
Writes data/scans.json     {"asof", "k": [names of the figures], "s": {symbol: [figures]}, "top": [the 750 stocks of the Market health page]}
         st   stage 1 to 4, the same rule as compute_market_health.py (150-day average and its slope over 20 sessions)
         sd   sessions in this stage
         sn   sessions since the stock entered stage 2 after at least 30 sessions outside it; only while it is still in stage 2
         ab   % above or below the 150-day average
         hd   sessions since the last new 52-week closing high (0 = today), up to 60
         hv   volume that day, times the average of the 50 sessions before it
         rx   sessions since 3-month relative strength against the Nifty 500 crossed above 0 after a month mostly below (15 of 20 sessions); only while it is still above
         r3   3-month relative strength against the Nifty 500, %
       data/rotation.json  every Nifty 500 sector: 3-month and 6-month relative strength against the Nifty 500 (x) and its change in 21 sessions (y), now and weekly for 12 weeks back
         a sector moves with the market value of its stocks; stocks without a price on both days are left out of that day"""
import csv, datetime as dt, json, os
import numpy as np
import pandas as pd

D = "data"; BACK = 60; WEEKS = 12


def read(path):
    d = pd.read_csv(path); d["Date"] = pd.to_datetime(d["Date"].astype(str).str[:10], errors="coerce")
    d = d.dropna(subset=["Date"]).drop_duplicates("Date", keep="last").set_index("Date")
    c = pd.to_numeric(d["Close"], errors="coerce"); v = pd.to_numeric(d["Volume"], errors="coerce") if "Volume" in d else c * np.nan
    return c[c > 0], v


def since(mask):
    """sessions since mask was last true, per column; NaN if never"""
    a = mask.values; n = len(a); last = np.where(a.any(axis=0), n - 1 - a[::-1].argmax(axis=0), -1)
    return pd.Series(np.where(last < 0, np.nan, n - 1 - last), index=mask.columns)


def main():
    uni = pd.read_csv(f"{D}/universe.csv"); uni["symbol"] = uni["symbol"].astype(str); top = [s for s in uni["symbol"] if os.path.exists(f"{D}/prices/{s}.csv")]
    allf = f"{D}/universe_all.csv"; more = [s for s in pd.read_csv(allf)["symbol"].astype(str) if s not in set(top)] if os.path.exists(allf) else []
    close, vol, bad = {}, {}, []
    for s in top + more:
        p = f"{D}/prices/{s}.csv"
        if not os.path.exists(p): continue
        try:
            c, v = read(p)
            if len(c) >= 60: close[s], vol[s] = c.tail(900), v.tail(900)
        except Exception as e: bad.append(f"{s}: {e!r}"[:80])
    T = pd.concat({s: close[s] for s in top if s in close}, axis=1, sort=True).sort_index(); T = T[T.notna().sum(axis=1) >= max(20, 0.4 * T.shape[1])]     # the same trading days as the Market health page
    C = pd.concat(close, axis=1, sort=True).reindex(T.index); V = pd.concat(vol, axis=1, sort=True).reindex(index=T.index, columns=C.columns)
    live = C.iloc[-5:].notna().any()                                                                        # traded in the last week
    M = C.rolling(150, min_periods=150).mean(); slope = M / M.shift(20) - 1; ok = M.notna() & C.notna() & slope.notna()
    st = pd.DataFrame(0, index=C.index, columns=C.columns)
    st = st.mask(ok & (C < M) & (slope >= 0), 1).mask(ok & (C > M) & (slope > 0), 2).mask(ok & (C > M) & (slope <= 0), 3).mask(ok & (C < M) & (slope < 0), 4)
    now = st.iloc[-1]; sd = since(st.ne(now, axis=1))
    two = st.eq(2); sn = since(two & (two.shift(1).rolling(30).sum() == 0) & (st.shift(1) > 0)); sn = sn.where((now == 2) & (sn <= BACK))
    H = C.rolling(252, min_periods=200).max(); hi = (C >= H) & H.notna(); hd = since(hi.iloc[-BACK - 1:]); hd = hd.where(hd <= BACK)
    vr = V / V.shift(1).rolling(50, min_periods=30).mean()
    B = read(f"{D}/prices/NIFTY500.csv")[0].reindex(C.index).ffill()
    R = {n: ((C / C.shift(n)).div(B / B.shift(n), axis=0) - 1) * 100 for n in (63,)}[63]
    below = (R <= 0).where(R.notna()); rx = since((R > 0) & (R.shift(1) <= 0) & (below.shift(1).rolling(20).sum() >= 15)); rx = rx.where((R.iloc[-1] > 0) & (rx <= BACK))
    num = lambda v, d=0: None if v is None or not np.isfinite(v) else (int(v) if d == 0 else round(float(v), d)); out = {}
    for s in C.columns:
        if not live[s] or not now[s]: continue
        h = hd[s]; i = len(C) - 1 - int(h) if np.isfinite(h) else None; x = C[s].iloc[-1]
        out[s] = [int(now[s]), num(sd[s]), num(sn[s]), num((x / M[s].iloc[-1] - 1) * 100, 1), num(h), num(vr[s].iloc[i], 2) if i is not None else None, num(rx[s]), num(R[s].iloc[-1], 1)]
    asof = str(C.index[-1].date()); gen = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M"); tops = [s for s in T.columns if s in out]
    json.dump({"asof": asof, "gen": gen, "k": ["st", "sd", "sn", "ab", "hd", "hv", "rx", "r3"], "top": tops, "s": out}, open(f"{D}/scans.json", "w"), separators=(",", ":"))

    # ---- sector rotation
    n5 = uni[uni["index"].astype(str) == "nifty500"] if "index" in uni else uni; sec = {s: i for s, i in zip(n5["symbol"], n5["industry"].fillna("")) if i and s in T.columns}; cap = {}
    for s in sec:
        try: cap[s] = float(json.load(open(f"{D}/metrics/{s}.json"))["valuation"]["market_cap_cr"])
        except Exception: pass
    groups = {}
    for s, i in sec.items():
        if cap.get(s, 0) > 0: groups.setdefault(i, []).append(s)
    rows = []; F = C.ffill(limit=5)
    for name, L in groups.items():
        if len(L) < 3: continue
        P = F[L]; W = P.div(P.iloc[-1]) * pd.Series({s: cap[s] for s in L}); prev = W.shift(1); both = W.notna() & prev.notna()
        g = (W.where(both).sum(axis=1) / prev.where(both).sum(axis=1).replace(0, np.nan)).fillna(1).cumprod(); w = {}
        for key, n in (("3m", 63), ("6m", 126)):
            x = ((g / g.shift(n)) / (B / B.shift(n)) - 1) * 100; y = x - x.shift(21)
            w[key] = [[num(x.iloc[-1 - 5 * k], 2), num(y.iloc[-1 - 5 * k], 2)] for k in range(WEEKS, -1, -1)]
        best = sorted((s for s in L if s in out and out[s][7] is not None), key=lambda s: -out[s][7])
        rows.append({"n": name, "c": len(L), "mc": round(sum(cap[s] for s in L)), "w": w, "up": sum(out[s][0] == 2 for s in L if s in out), "best": [[s, out[s][7]] for s in best[:4]], "last": [[s, out[s][7]] for s in best[::-1][:4]]})
    rows.sort(key=lambda r: -(r["w"]["3m"][-1][0] or -999))
    json.dump({"asof": asof, "gen": gen, "dates": [str(C.index[-1 - 5 * k].date()) for k in range(WEEKS, -1, -1)], "rows": rows}, open(f"{D}/rotation.json", "w"), separators=(",", ":"))
    c = now[tops].value_counts().to_dict(); S = pd.DataFrame(out, index=["st", "sd", "sn", "ab", "hd", "hv", "rx", "r3"]).T
    print(f"scans {asof}: {len(out)} stocks; top 750 stages {c}; new in stage 2 within 10 sessions {int((S.sn <= 10).sum())}; new high within 5 on 1.5x volume {int(((S.hd <= 4) & (S.hv >= 1.5)).sum())}; strength above 0 within 10 {int((S.rx <= 10).sum())}; sectors {len(rows)}; unreadable {len(bad)} {bad[:3]}")


if __name__ == "__main__": main()
