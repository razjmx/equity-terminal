"""CAN SLIM inputs for every stock -> data/canslim.json  (one compact row per stock, plus the market-direction line).
William O'Neil, "How to Make Money in Stocks".  Inputs and how each letter is measured here:
 C  current quarter: EPS growth vs the same quarter a year ago (cq), the quarter before that (cq1, to see acceleration), sales growth (cs)
 A  annual: EPS growth over 3 years, a year (CAGR of trailing-4-quarter EPS) (ae3); ROE comes from the existing screener field
 N  new highs: % below the 52-week high (nh, 0 = at the high)
 S  supply and demand: last 5 sessions' average volume / the 50 sessions before (vs); share of the up-day volume is left out on purpose
 L  leader: relative-strength rating 1 to 99, an IBD-style weighted 12-month price performance ranked across all stocks (rsr)
 I  institutions: FII + DII holding % (inst) and its change over the last quarter in points (instd)
 M  market direction: Nifty 500 against its 50 and 200-day averages
Reads data/prices/*.csv, data/nsefin_h/*.json, data/nsefin/*.json, data/statements/*.json (fallback), data/shareholding/*.json."""
import os, json, csv, glob, datetime as dt, statistics

def num(x):
    try:
        v = float(x); return v if v == v else None
    except Exception: return None

def growth(a, b):
    """% change from b to a; None when the base is zero or negative (a loss makes growth meaningless)"""
    if a is None or b is None or b <= 0: return None
    return round((a / b - 1) * 100, 1)

def load(p):
    try: return json.load(open(p))
    except Exception: return None

# ---------- prices ----------
P = {}
for f in glob.glob("data/prices/*.csv"):
    s = os.path.basename(f)[:-4]
    if s.isupper() and s in ("NIFTY50", "NIFTY500", "NIFTYMID150", "NIFTYSML250", "SENSEX", "BANKNIFTY"): continue
    rows = []
    try:
        for r in csv.DictReader(open(f)):
            c, h, v = num(r.get("Close")), num(r.get("High")), num(r.get("Volume"))
            if c and c > 0: rows.append((r["Date"][:10], c, h or c, v or 0))
    except Exception: continue
    if len(rows) >= 60: P[s] = rows
last_day = max((v[-1][0] for v in P.values()), default="")
cut = (dt.date.fromisoformat(last_day) - dt.timedelta(days=10)).isoformat() if last_day else ""

OUT, rsraw = {}, {}
for s, rows in P.items():
    if rows[-1][0] < cut: continue                       # not trading
    c = [r[1] for r in rows]; n = len(c)
    o = {}
    w = rows[-252:]; hi = max(r[2] for r in w)
    o["nh"] = round((c[-1] / hi - 1) * 100, 1)
    if n >= 56:
        va = [r[3] for r in rows]; a5 = sum(va[-5:]) / 5; b50 = sum(va[-55:-5]) / 50
        if b50 > 0: o["vs"] = round(a5 / b50, 2)
    if n >= 253:
        p = lambda k: c[-1] / c[-1 - k] - 1
        rsraw[s] = 0.4 * p(63) + 0.2 * p(126) + 0.2 * p(189) + 0.2 * p(252)
    OUT[s] = o
srt = sorted(rsraw.values()); m = len(srt)
import bisect
for s, v in rsraw.items():
    OUT[s]["rsr"] = max(1, min(99, round(bisect.bisect_left(srt, v) / max(m - 1, 1) * 98) + 1))

# ---------- quarterly and annual earnings ----------
def quarters(s):
    q = {}
    for src in (f"data/nsefin_h/{s}.json", f"data/nsefin/{s}.json"):      # the current file overrides the older one for a quarter both hold
        j = load(src)
        for x in (j or {}).get("q", []) or []:
            if x.get("d"): q[x["d"]] = x
    return [q[k] for k in sorted(q)]

def yfq(s):
    """fallback: Yahoo quarterly income (about 5 quarters), rows by name"""
    j = load(f"data/statements/{s}.json"); qi = (j or {}).get("quarterly_income") or {}
    ds = qi.get("dates") or []; rows = {r[0]: r[1] for r in qi.get("rows", [])}
    e = rows.get("Diluted EPS") or rows.get("Basic EPS"); rv = rows.get("Total Revenue")
    if not e or not ds: return []
    return [{"d": ds[i][:10], "eps": num(e[i]), "inc": num(rv[i]) if rv else None} for i in range(len(ds))]

def ago(ds, d, yrs=1):
    t = dt.date.fromisoformat(d); t = t.replace(year=t.year - yrs)
    for x in ds:
        if abs((dt.date.fromisoformat(x["d"]) - t).days) <= 20: return x
    return None

for s in OUT:
    q = quarters(s)
    if len(q) < 5: q = yfq(s) if len(yfq(s)) > len(q) else q
    if len(q) >= 2:
        q = sorted(q, key=lambda x: x["d"]); L = q[-1]
        # a stale latest quarter (older than 200 days) is not "current"
        if (dt.date.fromisoformat(last_day or L["d"]) - dt.date.fromisoformat(L["d"])).days <= 200:
            b = ago(q, L["d"])
            if b:
                g = growth(num(L.get("eps")), num(b.get("eps")))
                if g is not None: OUT[s]["cq"] = g
                g = growth(num(L.get("inc")), num(b.get("inc")))
                if g is not None: OUT[s]["cs"] = g
            L1 = q[-2]; b1 = ago(q, L1["d"])
            if b1:
                g = growth(num(L1.get("eps")), num(b1.get("eps")))
                if g is not None: OUT[s]["cq1"] = g
            OUT[s]["qd"] = L["d"]
    # annual: trailing 4-quarter EPS now against 3 years ago
    if len(q) >= 16:
        e = [num(x.get("eps")) for x in q]
        if None not in e[-4:] and None not in e[-16:-12]:
            now, old = sum(e[-4:]), sum(e[-16:-12])
            if old > 0 and now > 0: OUT[s]["ae3"] = round(((now / old) ** (1 / 3) - 1) * 100, 1)
    if "ae3" not in OUT[s]:
        j = load(f"data/statements/{s}.json"); ai = (j or {}).get("annual_income") or {}
        rows = {r[0]: r[1] for r in ai.get("rows", [])}; e = rows.get("Diluted EPS") or rows.get("Basic EPS")
        if e and len(e) >= 4 and num(e[-4]) and num(e[-1]) and num(e[-4]) > 0 and num(e[-1]) > 0:
            OUT[s]["ae3"] = round(((num(e[-1]) / num(e[-4])) ** (1 / 3) - 1) * 100, 1)

# ---------- institutions ----------
for f in glob.glob("data/shareholding/*.json"):
    s = os.path.basename(f)[:-5]
    if s not in OUT: continue
    qs = (load(f) or {}).get("quarters") or []
    qs = [x for x in qs if num(x.get("fii")) is not None and num(x.get("dii")) is not None]
    if qs:
        OUT[s]["inst"] = round(num(qs[-1]["fii"]) + num(qs[-1]["dii"]), 1)
        if len(qs) >= 2: OUT[s]["instd"] = round(OUT[s]["inst"] - (num(qs[-2]["fii"]) + num(qs[-2]["dii"])), 1)

# ---------- market direction (M) ----------
M = None
try:
    ix = [(r["Date"][:10], float(r["Close"])) for r in csv.DictReader(open("data/prices/NIFTY500.csv")) if num(r.get("Close"))]
    ix.sort(); c = [x[1] for x in ix]
    if len(c) >= 210:
        m50, m200 = sum(c[-50:]) / 50, sum(c[-200:]) / 200; hi = max(c[-252:])
        up = c[-1] > m50 and m50 > m200; down = c[-1] < m50 and c[-1] < m200
        M = {"d": ix[-1][0], "close": round(c[-1], 1), "m50": round(m50, 1), "m200": round(m200, 1), "off": round((c[-1] / hi - 1) * 100, 1),
             "state": "Confirmed uptrend" if up else "Downtrend" if down else "Under pressure"}
except Exception as e:
    print("market direction:", e)

json.dump({"generated": dt.datetime.utcnow().strftime("%Y-%m-%d %H:%M"), "prices_to": last_day, "m": M, "s": OUT}, open("data/canslim.json", "w"), separators=(",", ":"))
k = lambda f: sum(1 for v in OUT.values() if f in v)
print(f"canslim: {len(OUT)} stocks; with C {k('cq')}, sales {k('cs')}, A {k('ae3')}, rating {k('rsr')}, volume {k('vs')}, institutions {k('inst')}; market: {M and M['state']}")
