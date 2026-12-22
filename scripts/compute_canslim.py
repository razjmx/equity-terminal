"""CAN SLIM inputs for every stock -> data/canslim.json  (one compact row per stock, plus the market-direction line).
William O'Neil, "How to Make Money in Stocks".  Inputs and how each letter is measured here:
 C  current quarter: EPS growth vs the same quarter a year ago (cq), the quarter before that (cq1, to see acceleration), sales growth (cs); eq = EPS of the latest 8 quarters, newest first
 A  annual: EPS growth over 3 years, a year (CAGR of trailing-4-quarter EPS) (ae3) and the weakest of the 3 single-year growths (aem); ROE comes from the existing screener field.
    Older EPS is restated to today's share count using NSE's record of splits and bonus issues (data/corp_actions.json), checked against the share count implied by profit / EPS in every filing
 N  new highs: % below the 52-week high (nh, 0 = at the high)
 S  supply and demand: last 5 sessions' average volume / the 50 sessions before (vs); up-day volume / down-day volume over 50 sessions (ud)
 L  leader: relative-strength rating 1 to 99, an IBD-style weighted 12-month price performance ranked against liquid stocks only (rsr)
 I  institutions: FII + DII holding % (inst) and its change over the last quarter in points (instd)
 M  market direction: Nifty 500 against its 50 and 200-day averages, and heavy-volume down days in the last 25 sessions (O'Neil's distribution days)
Prices: a one-day fall that matches a clean split or bonus ratio (1/2, 1/3, 1/4, 1/5, 1/10, 1/20), within 3%, on a day with at least 1.5 times the usual volume is treated as an unadjusted split and earlier prices and volumes are adjusted.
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
SPLITS = [(1/2, .03), (1/3, .03), (1/4, .03), (1/5, .03), (1/10, .03), (1/20, .03)]      # only whole-number splits: ratios such as 2/3 or 3/4 are also what a real crash looks like (Adani Enterprises, Feb 2023)
SPLIT_LOG = []
def split_adjust(rows, sym=""):
    """rows: [(date, close, high, volume)]; undo unadjusted splits and bonus issues; returns (rows, number of events)"""
    ev = []
    for i in range(1, len(rows)):
        q = rows[i][1] / rows[i - 1][1]
        if q < .85:
            va = sum(r[3] for r in rows[max(0, i - 20):i]) / max(1, len(rows[max(0, i - 20):i]))
            if not (va > 0 and rows[i][3] >= 1.5 * va): continue        # an unadjusted split also multiplies the share volume
            for t, tol in SPLITS:
                if abs(q / t - 1) <= tol: ev.append((i, t if abs(q / t - 1) > 1e-9 else q)); SPLIT_LOG.append((sym, rows[i][0], round(q, 3), round(t, 3))); break
    if not ev: return rows, 0
    out = []
    for j, (d, c, h, v) in enumerate(rows):
        f = 1.0
        for i, t in ev:
            if j < i: f *= t       # earlier prices are scaled down to the post-split basis
        out.append((d, c * f, h * f, v / f))
    return out, len(ev)

P, nsplit = {}, 0
for f in glob.glob("data/prices/*.csv"):
    s = os.path.basename(f)[:-4]
    if s in ("NIFTY50", "NIFTY500", "NIFTYMID150", "NIFTYSML250", "SENSEX", "BANKNIFTY"): continue
    rows = []
    try:
        for r in csv.DictReader(open(f)):
            c, h, v = num(r.get("Close")), num(r.get("High")), num(r.get("Volume"))
            if c and c > 0: rows.append((r["Date"][:10], c, h or c, v or 0))
    except Exception: continue
    if len(rows) >= 60:
        rows, k = split_adjust(rows, s); nsplit += k; P[s] = rows
last_day = max((v[-1][0] for v in P.values()), default="")
cut = (dt.date.fromisoformat(last_day) - dt.timedelta(days=10)).isoformat() if last_day else ""

OUT, rsraw, liquid = {}, {}, set()
for s, rows in P.items():
    if rows[-1][0] < cut: continue                       # not trading
    c = [r[1] for r in rows]; n = len(c)
    o = {}
    w = rows[-252:]; hi = max(r[2] for r in w)
    o["nh"] = round((c[-1] / hi - 1) * 100, 1)
    if n >= 56:
        va = [r[3] for r in rows]; a5 = sum(va[-5:]) / 5; b50 = sum(va[-55:-5]) / 50
        if b50 > 0: o["vs"] = round(a5 / b50, 2)
        up = sum(va[i] for i in range(n - 50, n) if c[i] > c[i - 1]); dn = sum(va[i] for i in range(n - 50, n) if c[i] < c[i - 1])
        if dn > 0: o["ud"] = round(up / dn, 2)
        tv = sorted(c[i] * va[i] for i in range(n - 50, n))[25]     # median traded value, rupees
        if tv >= 1e7 and c[-1] >= 10: liquid.add(s)
    if n >= 253:
        p = lambda k: c[-1] / c[-1 - k] - 1
        rsraw[s] = 0.4 * p(63) + 0.2 * p(126) + 0.2 * p(189) + 0.2 * p(252)
    OUT[s] = o
import bisect
pool = sorted(v for s, v in rsraw.items() if s in liquid); m = len(pool)
for s, v in rsraw.items():
    OUT[s]["rsr"] = max(1, min(99, round(bisect.bisect_left(pool, v) / max(m - 1, 1) * 98) + 1))
    if s not in liquid: OUT[s]["il"] = 1          # thin stock: rated against liquid stocks but flagged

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
    e = rows.get("Diluted EPS") or rows.get("Basic EPS"); rv = rows.get("Total Revenue"); pt = rows.get("Net Income")
    if not e or not ds: return []
    return [{"d": ds[i][:10], "eps": num(e[i]), "inc": num(rv[i]) if rv else None, "pat": num(pt[i]) if pt else None} for i in range(len(ds))]

def ago(ds, d, yrs=1):
    t = dt.date.fromisoformat(d); t = t.replace(year=t.year - yrs)
    for x in ds:
        if abs((dt.date.fromisoformat(x["d"]) - t).days) <= 20: return x
    return None

SPL = ()      # the old guess from profit growth is retired: restate() below uses NSE's own corporate-action record instead
PB = [False]     # set when profit growth had to stand in for EPS growth (banks and a few filings carry no EPS)
def eps_ratio(en, eo, pn, po):
    """EPS now / EPS then, after removing a split or bonus: if EPS grew by much less than profit by a clean 1/k factor, the share count rose k-fold.
    When a filing has no EPS at all, profit growth is used instead and PB is set."""
    if en is None or eo is None:
        if pn is not None and po is not None and pn > 0 and po > 0: PB[0] = True; return pn / po, False
        return None, False
    if eo <= 0 or en <= 0: return None, False
    r = en / eo
    if pn and po and pn > 0 and po > 0:
        f = r / (pn / po)
        for k in SPL:
            if abs(f * k - 1) < 0.08: return r * k, True
    return r, False

def ttm(q, i, key):
    """sum of 4 consecutive quarters ending at index i, or None when the quarters are not consecutive or a value is missing"""
    if i < 3: return None
    seg = q[i - 3:i + 1]
    for a, b in zip(seg, seg[1:]):
        if not 70 <= (dt.date.fromisoformat(b["d"]) - dt.date.fromisoformat(a["d"])).days <= 110: return None
    v = [num(x.get(key)) for x in seg]
    return None if None in v else sum(v)

ACT = load("data/corp_actions.json") or {}
CLEAN = (2, 3, 4, 5, 10, 20)       # whole-number jumps that look like a split or bonus. 1.5x or 2.5x without a record is far more often a real share issue.

def implied(x):
    e, p = num(x.get("eps")), num(x.get("pat"))
    return p / e if e and p and e > 0 and p > 0 else None        # shares in lakh, when profit is in lakh and EPS in rupees

def restate(sym, q):
    """Put every quarter's EPS on the latest share count, using NSE's record of splits and bonus issues.
    1. A filing whose profit/EPS share count is out of line with both neighbouring quarters, which then agree with each other, is a one-quarter data fault:
       its EPS is set aside (profit growth is used for it instead and the stock is marked).
    2. Actions on the same day multiply (a split and a bonus together). For each action, latest first, the quarter where the filed share count actually
       jumps by that factor (within 12%), nearest the ex-date, is found; every quarter before it is divided by the factor. Companies do not always
       restate at the ex-date, and a filing made late may already be restated, so the jump itself is what is trusted.
    3. Whatever whole-number jump remains with no matching record cannot be told from a data fault: the stock is left out of the EPS tests.
    Returns (quarters, quarters restated, reason or None, number of one-quarter faults set aside)."""
    rec = ACT.get(sym)
    q2 = [dict(x) for x in q]; n = len(q2); ap = [1.0] * n; touched = 0; blips = 0
    sh = [implied(x) for x in q2]
    for i in range(1, n - 1):
        if sh[i] and sh[i - 1] and sh[i + 1] and abs(sh[i - 1] / sh[i + 1] - 1) <= 0.10 and (sh[i] / sh[i - 1] >= 1.25 or sh[i] / sh[i - 1] <= 0.8):
            q2[i]["eps"] = None; blips += 1
    acts = {}
    for a in (rec or {}).get("a", []): acts[a["d"]] = acts.get(a["d"], 1.0) * a["f"]
    for E, f in sorted(acts.items(), reverse=True):
        if abs(f - 1) < 1e-6: continue
        Ed = dt.date.fromisoformat(E); best = None
        valid = [(i, implied(q2[i]) * ap[i]) for i in range(n) if implied(q2[i])]
        for (i1, a1), (i2, a2) in zip(valid, valid[1:]):
            if abs((a2 / a1) / f - 1) > 0.12: continue
            days = (dt.date.fromisoformat(q2[i2]["d"]) - Ed).days
            if -200 <= days <= 450 and (best is None or abs(days) < abs(best[1])): best = (i2, days)
        if best:
            for j in range(best[0]):
                ap[j] *= f; touched += 1
    for j in range(n):
        if ap[j] != 1.0 and num(q2[j].get("eps")) is not None: q2[j]["eps"] = q2[j]["eps"] / ap[j]
    sh2 = [(i, implied(x)) for i, x in enumerate(q2) if implied(x)]
    for (i1, a1), (i2, a2) in zip(sh2, sh2[1:]):
        r = a2 / a1
        for c in CLEAN:
            if abs(r / c - 1) <= 0.06 or abs(r * c - 1) <= 0.06:
                return q2, touched, f"share count changed about {c:g} times at {q2[i2]['d']} with no matching split or bonus in NSE's record" + ("" if rec else " (corporate actions not fetched for this stock)"), blips
    return q2, touched, None, blips

WHY, WHYA, UNV = {}, {}, {}
for s in OUT:
    q = sorted(quarters(s), key=lambda x: x["d"]); src = "nse"
    q, nrs, unv, nbl = restate(s, q)
    if nrs: OUT[s]["sp"] = 1
    if nbl: OUT[s]["bq"] = nbl      # NSE filings only: no second-hand fallback, so every growth figure is the company's own filed number
    if len(q) < 2: WHY[s] = "no quarterly results in our files"; continue
    L = q[-1]
    if (dt.date.fromisoformat(last_day or L["d"]) - dt.date.fromisoformat(L["d"])).days > 200: WHY[s] = f"latest quarter {L['d']} is stale"; continue
    OUT[s]["qd"] = L["d"]; OUT[s]["qs"] = src
    PB[0] = False
    b = ago(q, L["d"]); why = None
    if not b: why = "no year-ago quarter in our files"
    else:
        r, adj = eps_ratio(num(L.get("eps")), num(b.get("eps")), num(L.get("pat")), num(b.get("pat")))
        if r is not None: OUT[s]["cq"] = round((r - 1) * 100, 1)
        else: why = "year-ago EPS is zero or negative (growth is undefined)" if num(b.get("eps")) is not None else "EPS missing"
        if adj: OUT[s]["sp"] = 1
        g = growth(num(L.get("inc")), num(b.get("inc")))
        if g is not None: OUT[s]["cs"] = g
    # EPS of the latest 8 quarters, newest first, after restate() has adjusted for splits and bonuses (used by field-against-field screens such as EPS Growth Scan).
    # A gap in the quarter sequence ends the list. A filing with no EPS uses profit for every quarter in the list, and the stock is marked pb.
    key = "eps" if num(L.get("eps")) is not None else "pat"
    eq = []
    for i in range(len(q) - 1, max(-1, len(q) - 9), -1):
        if i < len(q) - 1:
            gap = (dt.date.fromisoformat(q[i + 1]["d"]) - dt.date.fromisoformat(q[i]["d"])).days
            if not 70 <= gap <= 115: break
        v = num(q[i].get(key)); eq.append(round(v, 2) if v is not None else None)
    if any(v is not None for v in eq):
        OUT[s]["eq"] = eq + [None] * (8 - len(eq))
        if key == "pat": OUT[s]["pb"] = 1
    L1 = q[-2]; b1 = ago(q, L1["d"])
    if b1:
        r1, _ = eps_ratio(num(L1.get("eps")), num(b1.get("eps")), num(L1.get("pat")), num(b1.get("pat")))
        if r1 is not None: OUT[s]["cq1"] = round((r1 - 1) * 100, 1)
    if why: WHY[s] = why
    if PB[0]: OUT[s]["pb"] = 1
    # annual: trailing four quarters now, 1, 2 and 3 years ago -> three single-year growths (O'Neil asks for 25% or more in each)
    n = len(q); AW = None
    if n < 16: AW = f"only {n} quarters in our files (a 3-year test needs 16)"
    else:
        T = [ttm(q, n - 1 - 4 * k, "eps") for k in range(4)]
        PT = [ttm(q, n - 1 - 4 * k, "pat") for k in range(4)]
        use = None
        if None not in T: use = (T, PT)
        elif None not in PT: use = (PT, PT); OUT[s]["pb"] = 1           # no EPS in the filings: profit growth stands in
        if use:
            gs, ok = [], True
            for k in range(3):
                r, adj = eps_ratio(use[0][k], use[0][k + 1], use[1][k], use[1][k + 1])
                if r is None: ok = False; break
                gs.append((r - 1) * 100)
                if adj: OUT[s]["sp"] = 1
            if ok:
                OUT[s]["aem"] = round(min(gs), 1)
                OUT[s]["ae3"] = round((((1 + gs[0] / 100) * (1 + gs[1] / 100) * (1 + gs[2] / 100)) ** (1 / 3) - 1) * 100, 1)
            else: AW = "EPS or profit was zero or negative in one of the last 4 years (growth is undefined)"
        else:
            # a quarter is missing from the sequence. An estimate across the gap was tested and is too far from the true figure, so the stock is left out and listed in the report
            AW = "a quarter is missing in the last 4 years, so the annual growth cannot be built exactly"
    if "ae3" not in OUT[s]: AW = AW or "no annual data"
    if unv:
        for kx in ("cq", "cq1", "ae3", "aem", "pb", "eq"): OUT[s].pop(kx, None)
        WHY[s] = WHYA[s] = UNV[s] = unv
    elif "ae3" not in OUT[s]: WHYA[s] = AW or "no annual data"

# ---------- ROE confirmed by two independent calculations ----------
PE = {x["s"]: x for x in (load("data/peers.json") or {}).get("stocks", [])}
for s in OUT:
    OUT[s]["lq"] = 1 if s in liquid else 0
    a = (PE.get(s) or {}).get("roe")                                  # 1: the site's ROE field (Yahoo fundamentals)
    q = sorted(quarters(s), key=lambda x: x["d"])
    f = load(f"data/nsefin/{s}.json") or load(f"data/nsefin_h/{s}.json") or {}
    mult = {"lakh": 1e5, "crore": 1e7, "million": 1e6}.get(f.get("unit"), None)
    if a is None or mult is None or len(q) < 4: continue
    pt = ttm(q, len(q) - 1, "pat")                                    # 2: NSE filed profit for the last 4 quarters over the latest year-end equity
    ab = (load(f"data/statements/{s}.json") or {}).get("annual_balance") or {}
    rows = {r[0]: r[1] for r in ab.get("rows", [])}; eq = rows.get("Stockholders Equity") or rows.get("Common Stock Equity"); ds = ab.get("dates") or []
    if pt is None or not eq: continue
    k = max((i for i, v in enumerate(eq) if num(v) and num(v) > 0), default=None)
    if k is None or (dt.date.fromisoformat(q[-1]["d"]) - dt.date.fromisoformat(ds[k][:10])).days > 460: continue
    b = pt * mult / num(eq[k]) * 100
    OUT[s]["roe2"] = round(b, 1)
    OUT[s]["roec"] = round(min(a, b), 1)                              # the lower of the two: passes only when both agree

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
    ix = [(r["Date"][:10], float(r["Close"]), num(r.get("Volume")) or 0) for r in csv.DictReader(open("data/prices/NIFTY500.csv")) if num(r.get("Close"))]
    ix.sort(); c = [x[1] for x in ix]; vol = [x[2] for x in ix]
    if len(c) >= 210:
        m50, m200 = sum(c[-50:]) / 50, sum(c[-200:]) / 200; hi = max(c[-252:])
        cv = [(x[1], x[2]) for x in ix if x[2] > 0]            # sessions with a volume figure (today's partial row has none)
        dd = sum(1 for i in range(len(cv) - 25, len(cv)) if cv[i][0] / cv[i - 1][0] - 1 <= -0.002 and cv[i][1] > cv[i - 1][1]) if len(cv) > 30 else None
        up = c[-1] > m50 and m50 > m200; down = c[-1] < m50 and c[-1] < m200
        state = "Downtrend" if down else "Under pressure"
        if up: state = "Confirmed uptrend" if (dd is None or dd <= 5) else "Uptrend under pressure"
        M = {"d": ix[-1][0], "close": round(c[-1], 1), "m50": round(m50, 1), "m200": round(m200, 1), "off": round((c[-1] / hi - 1) * 100, 1), "dd": dd, "state": state}
except Exception as e:
    print("market direction:", e)

json.dump({"generated": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M"), "prices_to": last_day, "m": M, "s": OUT}, open("data/canslim.json", "w"), separators=(",", ":"))
k = lambda f: sum(1 for v in OUT.values() if f in v)
import collections
cnt = collections.Counter(WHY.values())
with open("data/canslim_missing.txt", "w") as fh:
    fh.write(f"{len(OUT)} stocks. Price splits adjusted: {nsplit}. Liquid stocks used for the RS rating pool: {len(liquid)}.\n")
    fh.write("\n== Quarter EPS growth (C) is missing\n")
    for r, n in cnt.most_common(): fh.write(f"\n{n} stocks: {r}\n  " + ", ".join(sorted(x for x, y in WHY.items() if y == r)[:60]) + "\n")
    fh.write("\n== 3-year EPS growth (A) is missing\n")
    for r, n in collections.Counter(WHYA.values()).most_common(): fh.write(f"\n{n} stocks: {r}\n  " + ", ".join(sorted(x for x, y in WHYA.items() if y == r)[:60]) + "\n")
    fh.write(f"\n== Split or bonus adjustments made to prices ({len(SPLIT_LOG)}): symbol, date, one-day price ratio, ratio treated as\n" + "\n".join(f"  {a} {b} {c} -> {d}" for a, b, c, d in sorted(SPLIT_LOG)) + "\n")
    fh.write(f"\nOne-quarter data faults set aside (EPS ignored for that quarter) in {k('bq')} stocks.\n")
    fh.write(f"\nEPS restated to today's share count for {k('sp')} stocks; left out because the share count changed without an NSE record: {len(UNV)} stocks; corporate actions on file for {len(ACT)} stocks.\n")
    fh.write(f"\nROE confirmed by two sources for {k('roec')} stocks.\n")
    fh.write(f"\nProfit growth used instead of EPS (no EPS in the filings): {k('pb')} stocks.. Split or bonus removed: {k('sp')} stocks.\n")
print(f"canslim: {len(OUT)} stocks; quarter EPS {k('cq')}, sales {k('cs')}, 3-year EPS {k('ae3')} (single years {k('aem')}), RS rating {k('rsr')}, volume {k('vs')}/{k('ud')}, institutions {k('inst')}; splits adjusted {nsplit}; market: {M and M['state']}")
print("why quarter EPS growth is missing:", dict(cnt)); print("why 3-year growth is missing:", dict(collections.Counter(WHYA.values())))
