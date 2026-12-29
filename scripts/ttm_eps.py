"""EPS of the last four quarters, on today's share count, for the P/E shown on the site. Same method as epsQuarters() and epsFix() in app.js (keep the two in step):
quarters come from data/nsefin (NSE's summary), nsefin_x (full results) and nsefin_h (older ones); splits and bonuses from data/corp_actions.json.
ttm(sym) -> {"eps", "core", "exc", "to", "own"} or None when four quarters in a row are not there or the newest is old.
  eps  = reported, sum of four quarters
  core = the same without exceptional items after 25% tax, only when the filings show them
  own  = profit of the four quarters, Rs lakh (owners' share when filed)"""
import datetime as dt, json, math, os, re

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
                if o.get(z) is None and _nz(x.get(z)) is not None: o[z] = x[z]
    Q = sorted((x for x in M.values() if x.get("a") is not None or x.get("b") is not None), key=lambda x: x["d"])
    if not Q: return []
    im = lambda x, e: math.log(x["pat"] / e) if e and x.get("pat") and x["pat"] / e > 0 else None
    apart = lambda y: y.get("a") is not None and y.get("b") is not None and abs(y["a"] - y["b"]) > max(.05 * abs(y["b"]), .03)
    for x in Q: x["eps"] = x["b"] if x.get("b") is not None else x["a"]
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


def ttm(sym, today=None):
    q = quarters(sym)[-4:]
    if len(q) < 4 or any(not 80 <= (_d(b["d"]) - _d(a["d"])).days <= 100 for a, b in zip(q, q[1:])): return None
    if ((today or dt.date.today()) - _d(q[-1]["d"])).days > MAX_AGE: return None
    eps = sum(x["eps"] for x in q); pr = [x.get("own") or x.get("pat") for x in q]; own = sum(pr) if None not in pr else None; core = eps; exc = sum(x.get("exc") or 0 for x in q)
    # exceptional items of a quarter as EPS: their share of that quarter's profit, after tax, at that quarter's share count
    if exc or any(x.get("exc") for x in q):
        for x, p in zip(q, pr):
            if x.get("exc") and p and x["eps"] * p > 0: core -= x["exc"] * (1 - TAX) * x["eps"] / p
    return {"eps": round(eps, 3), "core": round(core, 3), "exc": round(exc, 1), "to": q[-1]["d"], "own": own}
