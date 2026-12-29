"""EPS of the last four quarters, on today's share count, for the P/E shown on the site. Same method as epsQuarters() and epsFix() in app.js (keep the two in step):
quarters come from data/nsefin (NSE's summary), nsefin_x (full results) and nsefin_h (older ones); splits and bonuses from data/corp_actions.json.
ttm(sym) -> {"eps", "core", "exc", "to", "own"} or None when four quarters in a row are not there or the newest is old.
  eps  = reported, sum of four quarters
  core = the same without exceptional items after 25% tax, only when the filings show them
  own  = profit of the four quarters, Rs lakh (owners' share when filed)"""
import csv, datetime as dt, json, math, os, re

D = "data"; TAX = 0.25; MAX_AGE = 200        # days: results are due within 45 to 60 days of a quarter's end
_C = None


def _js(p):
    try: return json.load(open(p, encoding="utf-8"))
    except Exception: return None


def _d(s): return dt.date.fromisoformat(s)
def _med(v):
    v = sorted(v); n = len(v); return v[n // 2] if n % 2 else (v[n // 2 - 1] + v[n // 2]) / 2
def _nz(x): return x if isinstance(x, (int, float)) and x == x else None


def _filed(*files):
    o = {}
    for f in files:
        for d, v in ((f or {}).get("src") or {}).items():
            if d in o: continue
            m = re.match(r"^(\d{4}-\d\d-\d\d)", str(v)); t = None
            if m: t = _d(m[1])
            else:
                m = re.search(r"(\d\d-[A-Z][a-z]{2}-\d{4})", str(v))
                if m:
                    try: t = dt.datetime.strptime(m[1], "%d-%b-%Y").date()
                    except ValueError: t = None
            if t: o[d] = t
    return o


def fix(q, acts, filed):
    """q = [{d, eps, pat, own}] oldest first -> the same with EPS on today's share count"""
    n = len(q); ap = [1.0] * n
    def im(k):
        out = []
        for x in q:
            e, p = x.get("eps"), (x.get(k) or x.get("pat"))
            out.append(math.log(p / e) if e and p and e * p > 0 and abs(e) >= .05 else None)
        return out
    def rough(L):
        v = [x for x in L if x is not None]; d = [abs(b - a) for a, b in zip(v, v[1:])]
        return _med(d) + sum(min(x, .3) for x in d) / len(d) if d else 9
    lp, lo = im("pat"), im("own"); S = lo if rough(lo) < rough(lp) else lp
    by = {}
    for a in acts or []:
        o = by.setdefault(a["d"], {"f": 1.0, "r": set()}); k = f"{a.get('s')}{a['f']}"
        if k in o["r"]: continue
        o["r"].add(k); o["f"] *= a["f"]
    for E in sorted(by, reverse=True):
        f = by[E]["f"]
        if abs(f - 1) < 1e-6 or not n: continue
        Ed = _d(E); lf = math.log(f)
        fd = lambda x: (filed[x["d"]] - Ed).days if x["d"] in filed else (_d(x["d"]) - Ed).days + 35
        de = next((i for i, x in enumerate(q) if fd(x) >= 0), n)
        if de == 0: continue
        a, b = max(0, de - 6), min(n, de + 6); W = [(i, S[i] + math.log(ap[i])) for i in range(a, b) if S[i] is not None]; cut = de
        if de < n and sum(i < de for i, _ in W) >= 2 and sum(i >= de for i, _ in W) >= 1:
            def cost(c):
                v = [x + lf if i < c else x for i, x in W]; m = _med(v); return sum(min(abs(x - m), 1) for x in v)
            none = cost(a); best = 1e9
            for c in range(max(1, de - 2), min(n, de + 5) + 1):
                g = cost(c) + abs(c - de) * .02
                if g < best: best, cut = g, c
            if none <= best:
                if (Ed - _d(q[-1]["d"])).days > 0: cut = n
                else: continue
        for j in range(cut): ap[j] *= f
    return [dict(x, eps=x["eps"] / ap[i]) for i, x in enumerate(q)]


def quarters(sym):
    global _C
    if _C is None: _C = _js(f"{D}/corp_actions.json") or {}
    n = sym.replace("&", "_"); nf, xf, hf = (_js(f"{D}/{k}/{n}.json") for k in ("nsefin", "nsefin_x", "nsefin_h"))
    bs = (nf or {}).get("basis") or (xf or {}).get("basis"); M = {}
    for f, k in ((xf, "b"), (hf, "b"), (nf, "a")):
        if not f or f.get("unit") != "lakh" or (f.get("basis") and bs and f["basis"] != bs): continue
        for x in f.get("q") or []:
            o = M.setdefault(x["d"], {"d": x["d"]}); e = _nz(x.get("eps"))
            if e is not None and not (e == 0 and x.get("pat")) and o.get(k) is None: o[k] = e
            for z in ("pat", "own", "exc"):
                if z == "own" and x.get("ytd") and x.get("pat") and x.get("own") and abs(x["own"] / x["pat"] - 1) > .25: continue     # worked out from a half year whose owners' share was misfiled
                if o.get(z) is None and _nz(x.get(z)) is not None: o[z] = x[z]
    Q = sorted((x for x in M.values() if x.get("a") is not None or x.get("b") is not None), key=lambda x: x["d"])
    if not Q: return []
    im = lambda x, e: math.log(x["pat"] / e) if e and x.get("pat") and x["pat"] / e > 0 else None
    apart = lambda y: y.get("a") is not None and y.get("b") is not None and abs(y["a"] - y["b"]) > max(.05 * abs(y["b"]), .03)
    # basic EPS (NSE's summary) where it is there, so that every quarter is on one basis; the full results file gives diluted EPS
    # Diluted EPS is never above basic EPS, so a lower figure in the summary means it is for continuing business only (a business was sold): then the full figure is
    # the reported one, and "cont" keeps what part of it is continuing business
    for x in Q:
        a, b = x.get("a"), x.get("b"); less = a is not None and b is not None and 0 < a < b * .995
        x["eps"] = b if a is None or apart(x) or less else a
        if less and a > b * .3: x["cont"] = a / b
    for i, x in enumerate(Q):
        if not apart(x): continue
        nb = [im(Q[j], Q[j]["eps"]) for j in (i - 1, i + 1, i - 2, i + 2) if 0 <= j < len(Q) and not apart(Q[j])]; nb = [v for v in nb if v is not None][:2]; A, B = im(x, x["a"]), im(x, x["b"])
        if not nb or A is None or B is None: continue
        if min(abs(v - A) for v in nb) < min(abs(v - B) for v in nb) - .02: x["eps"] = x["a"]
    for i, x in enumerate(Q):
        p = x.get("own") or x.get("pat") or 0
        if not (x["eps"] * p < 0 and x["eps"] * (x.get("pat") or 0) < 0): continue
        nb = []
        for j in (i - 1, i + 1, i - 2, i + 2):
            if 0 <= j < len(Q):
                y = Q[j]; v = y.get("own") or y.get("pat") or 0
                if y["eps"] * v > 0: nb.append(math.log(v / y["eps"]))
        if len(nb) >= 2 and sum(abs(math.log(-p / x["eps"]) - v) < .12 for v in nb[:3]) >= 2: x["eps"] = -x["eps"]
    for x in Q:
        if "cont" in x and x["eps"] != x["b"]: del x["cont"]          # the full file's figure was the wrong one, so nothing was sold
    return fix(Q, (_C.get(sym) or {}).get("a"), _filed(xf, hf))


def ttm_yahoo(sym, shares, today=None):
    """second source, for companies whose filings we do not have (MCX and others that file at BSE only): Yahoo's last four quarters of net profit over today's
    share count. Same keys as ttm(), or None."""
    t = (_js(f"{D}/statements/{sym}.json") or {}).get("quarterly_income")
    if not t or not shares: return None
    R = {r[0]: r[1] for r in t.get("rows", [])}; v = R.get("Net Income Common Stockholders") or R.get("Net Income")
    if not v: return None
    L = list(zip(t["dates"], v))[-4:]
    if len(L) < 4 or any(_nz(x) is None for _, x in L) or any(not 80 <= (_d(b[0]) - _d(a[0])).days <= 100 for a, b in zip(L, L[1:])): return None
    if ((today or dt.date.today()) - _d(L[-1][0])).days > MAX_AGE: return None
    n = sum(x for _, x in L); u = sum(_nz(x) or 0 for x in (R.get("Total Unusual Items Excluding Goodwill") or R.get("Total Unusual Items") or [])[-4:])
    return {"eps": round(n / shares, 3), "core": round((n - u * (1 - TAX)) / shares, 3), "exc": round(u / 1e5, 1), "to": L[-1][0], "own": n / 1e5}


def ttm_ebitda(sym, today=None):
    """EBITDA of the last four quarters in Rs crore, before other income and exceptional items -> (value, last quarter, source) or None.
    From the filings; Yahoo's operating income plus depreciation where the filings are missing. Lenders have none."""
    today = today or dt.date.today()
    def run(L):
        L = sorted(L)[-4:]
        ok = len(L) == 4 and all(v is not None for _, v in L) and all(80 <= (_d(b[0]) - _d(a[0])).days <= 100 for a, b in zip(L, L[1:])) and (today - _d(L[-1][0])).days <= MAX_AGE
        return (sum(v for _, v in L), L[-1][0]) if ok else None
    x = _js(f"{D}/nsefin_x/{sym.replace('&', '_')}.json") or {}
    if x.get("unit") == "lakh" and not any(q.get("kind") == "bank" for q in x.get("q", [])[-4:]):
        r = run([(q["d"], _nz(q.get("ebitda"))) for q in x.get("q", [])])
        if r: return round(r[0] / 100, 1), r[1], "filings"
    t = (_js(f"{D}/statements/{sym}.json") or {}).get("quarterly_income")
    if t:
        R = {r[0]: r[1] for r in t.get("rows", [])}; o, p = R.get("Operating Income"), R.get("Reconciled Depreciation")
        if o and p:
            r = run([(d, a + b if _nz(a) is not None and _nz(b) is not None else None) for d, a, b in zip(t["dates"], o, p)])
            if r: return round(r[0] / 1e7, 1), r[1], "yahoo"
    return None


_R = None
def raised(sym, after):
    """money or assets that came in for new shares after a balance sheet, from data/capital_raises.csv -> (added to equity, of which cash), Rs crore"""
    global _R
    if _R is None:
        try: _R = list(csv.DictReader(open(f"{D}/capital_raises.csv", encoding="utf-8")))
        except Exception: _R = []
    L = [r for r in _R if r["symbol"].strip() == sym and r["date"].strip() > after]
    return sum(float(r["equity_cr"] or 0) for r in L), sum(float(r["cash_cr"] or 0) for r in L)


def raise_rows(sym):
    raised(sym, "9999"); return [r for r in _R if r["symbol"].strip() == sym]


def ttm_sales(sym, today=None):
    """revenue and operating profit (EBITDA less depreciation, before other income and one-offs) of the last four quarters from the filings, Rs crore
    -> {"rev", "ebit", "to", "q_rev", "q_ebit"} (q_ = the last quarter alone) or None"""
    x = _js(f"{D}/nsefin_x/{sym.replace('&', '_')}.json") or {}
    L = sorted(x.get("q", []), key=lambda q: q["d"])[-4:]
    if x.get("unit") != "lakh" or len(L) < 4 or any(q.get("kind") == "bank" or _nz(q.get("rev")) is None or _nz(q.get("ebitda")) is None or _nz(q.get("dep")) is None for q in L): return None
    if any(not 80 <= (_d(b["d"]) - _d(a["d"])).days <= 100 for a, b in zip(L, L[1:])) or ((today or dt.date.today()) - _d(L[-1]["d"])).days > MAX_AGE: return None
    e = [q["ebitda"] - q["dep"] for q in L]
    return {"rev": sum(q["rev"] for q in L) / 100, "ebit": sum(e) / 100, "to": L[-1]["d"], "q_rev": L[-1]["rev"] / 100, "q_ebit": e[-1] / 100}


def rupee_years(sym):
    """{financial year end: (revenue, owners' profit)} in Rs crore, each year added up from its four filed quarters. For a company whose yearly accounts reach us in dollars"""
    n = sym.replace("&", "_"); M = {}
    for k in ("nsefin_h", "nsefin_x"):
        f = _js(f"{D}/{k}/{n}.json") or {}
        if f.get("unit") == "lakh":
            for q in f.get("q", []): M[q["d"]] = q
    out = {}
    for y in {int(d[:4]) for d in M if d[5:7] == "03"}:
        L = [M.get(d) for d in (f"{y-1}-06-30", f"{y-1}-09-30", f"{y-1}-12-31", f"{y}-03-31")]
        if all(q and _nz(q.get("rev")) is not None and _nz(q.get("pat")) is not None for q in L):
            out[f"{y}-03-31"] = (sum(q["rev"] for q in L) / 100, sum(q.get("own") or q["pat"] for q in L) / 100)
    return out


def net_debt(sym, scale=1.0):
    """newest balance sheet: debt (leases included) + minority interest - cash and short-term investments, Rs crore -> (value, date) or None"""
    s = _js(f"{D}/statements/{sym}.json") or {}; best = None
    for k in ("annual_balance", "quarterly_balance"):
        t = s.get(k)
        if not t: continue
        R = {r[0]: r[1] for r in t.get("rows", [])}; g = lambda n, i: _nz((R.get(n) or [None] * 99)[i])
        for i, d in enumerate(t["dates"]):
            c = g("Cash Cash Equivalents And Short Term Investments", i); c = g("Cash And Cash Equivalents", i) if c is None else c; b = g("Total Debt", i)
            if c is None or (best and d <= best[1]): continue
            if b is None and any(g(n, i) for n in ("Long Term Debt", "Current Debt", "Net Debt")): continue
            best = (round(((b or 0) + (g("Minority Interest", i) or 0) - c) / 1e7 * scale, 1), d)      # no debt line at all = no debt
    return (round(best[0] - raised(sym, best[1])[1], 1), best[1]) if best else None


def ttm(sym, today=None):
    q = quarters(sym)[-4:]
    if len(q) < 4 or any(not 80 <= (_d(b["d"]) - _d(a["d"])).days <= 100 for a, b in zip(q, q[1:])): return None
    if ((today or dt.date.today()) - _d(q[-1]["d"])).days > MAX_AGE: return None
    eps = sum(x["eps"] for x in q); pr = [x.get("own") or x.get("pat") for x in q]; own = sum(pr) if None not in pr else None; core = eps; exc = sum(x.get("exc") or 0 for x in q)
    # exceptional items of a quarter as EPS: their share of that quarter's profit, after tax, at that quarter's share count
    if exc or any(x.get("exc") for x in q):
        for x, p in zip(q, pr):
            if x.get("exc") and p and x["eps"] * p > 0: core -= x["exc"] * (1 - TAX) * x["eps"] / p
    # a business sold during the year: count continuing business only. One normal quarter is asked for, so that a split is not taken for a sale
    cont = None; L = [x.get("cont") or 1 for x in q]
    L0 = [x["a"] / x["b"] if x.get("a") and x.get("b") else 1 for x in q]; half = sum(any(abs(k * m - 1) < .13 for m in (2, 5, 10)) for k in L0) > 1     # the same half, fifth or tenth in several quarters is a split
    if min(L) < .95 and max(L) > .97 and not half and all(x["eps"] > 0 for x in q):
        c = sum(x["eps"] * k for x, k in zip(q, L))
        if c < eps * .95: cont = round(c - (eps - core), 3); core = cont
    return {"eps": round(eps, 3), "core": round(core, 3), "exc": round(exc, 1), "to": q[-1]["d"], "own": own, "cont": cont is not None}
