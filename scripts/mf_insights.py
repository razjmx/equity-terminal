"""What we work out about each fund from data already saved. Runs in the "Mutual funds and ETFs" workflow, after the NAVs; no downloads.
  data/mf/ins.json   one small row per fund (direct plan code) for the lists: portfolio P/E, P/B, dividend yield, ROE, cap split, concentration, bond maturity,
                     month-end fund size, last month's and last year's net flow and growth
  data/mf/aum.json   the history: month-end fund size and net flow, quarterly average size and net flow, expense ratio by month, manager changes.
                     Months are only ever added here, so this file must not be deleted: the source shows the latest month only.
Net flow = size now - size before x (NAV now / NAV before), direct and regular NAV blended by plan size. It is an estimate: what is left after taking market
gains out of the change in size. IDCW payouts count as money going out, a scheme merged into the fund as money coming in.
Checked on November 2026 against AMFI's category totals: large cap -3,521 official, mid cap 3,801, flexi cap 3,122, corporate bond -1,901 (Rs Cr)."""
import bisect, collections, datetime as dt, glob, json, os, re, statistics, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ttm_eps

D = "data"; M = f"{D}/mf"
KEEP = 72                                                     # months of history kept
NOFLOW = re.compile(r"liquid|overnight", re.I)                # money moves in and out within days: our month-end figure does not match AMFI's
E0 = dt.date(2000, 1, 1); LOG = []


def js(p, d=None):
    try: return json.load(open(p, encoding="utf-8"))
    except Exception: return d


def core(r):
    n = re.sub(r"\b(direct|regular|growth|option|plan|idcw)\b", "", r["n"].lower())
    return r["a"], r["k"], re.sub(r"[^a-z0-9]", "", n)


NAV = {}
def load_nav():
    for f in glob.glob(f"{M}/c_*.json"):
        for s in js(f, {"s": []})["s"]: NAV[s["c"]] = (s["d"], s["v"])


def nav(c, d):
    if c not in NAV: return None
    ds, v = NAV[c]; x = (d - E0).days; i = bisect.bisect_right(ds, x) - 1
    return v[i] if i >= 0 and x - ds[i] <= 7 else None


def eom(ym):
    y, m = int(ym[:4]), int(ym[5:7])
    return dt.date(y + m // 12, m % 12 + 1, 1) - dt.timedelta(days=1)


def before(ym, n):
    t = int(ym[:4]) * 12 + int(ym[5:7]) - 1 - n
    return f"{t // 12}-{t % 12 + 1:02d}"


def qavg(c, q):
    """average NAV over the quarter ending in month q, from its four month ends"""
    v = [nav(c, eom(before(q, i))) for i in (3, 2, 1, 0)]
    return None if None in v else (v[0] / 2 + v[1] + v[2] + v[3] / 2) / 3


def growth(c, s, w, f):
    """f(code) before and now -> growth of the money invested, direct and regular blended by size"""
    a = f(c)
    if not a: return None
    b = f(s) if s else None
    return a if not b else w * a + (1 - w) * b


# ---- bonds: maturity date and coupon are read from the name, e.g. "BAJAJ FINANCE LIMITED 7.70 NCD 20SP29" ----
MN = dict(JA=1, JN=1, FB=2, FE=2, MR=3, MA=3, AP=4, MY=5, JU=6, JL=7, AG=8, AU=8, SP=9, SE=9, OT=10, OC=10, NV=11, NO=11, DC=12, DE=12, JAN=1, FEB=2, MAR=3, APR=4, MAY=5, JUN=6, JUL=7, AUG=8, SEP=9, OCT=10, NOV=11, DEC=12)
R1 = re.compile(r"(?<!\d)(\d{1,2})[/.\-](\d{1,2})[/.\-](20\d\d|\d\d)(?!\d)")
R2 = re.compile(r"(?<![\dA-Z])(\d{1,2})[ \-]?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC|JN|JA|FB|MR|AP|MY|JU|JL|AG|AU|SP|OT|NV|DC)[A-Z]*[ \-]?(20\d\d|\d\d)(?!\d)")
R3 = re.compile(r"(?<![\d.])(\d{1,2}\.\d{1,2})\s*%?(?![\d./])")


def maturity(name, a):
    n = name.upper()
    for d, m, y in [x.groups() for x in R1.finditer(n)] + [(d, MN[m], y) for d, m, y in (x.groups() for x in R2.finditer(n))]:
        try: x = dt.date(int(y) + (2000 if len(y) == 2 else 0), int(m), int(d))
        except ValueError: continue
        if a <= x <= dt.date(a.year + 55, 12, 31): return x
    return None


def duration(name, inst, yrs):
    """modified duration at a 7% yield, yearly coupons; a floating-rate bond resets, so it counts as half a year"""
    if re.search(r"\bFLT\b|FLOAT|\bFRB\b", (name + " " + inst).upper()): return min(yrs, 0.5)
    if yrs <= 1: return yrs / 1.07
    c = next((float(x) for x in R3.findall(name) if 3.5 <= float(x) <= 14), 0 if re.search(r"zero|strip", name + inst, re.I) else 7.0); y = 0.07; t = yrs; pv = tw = 0.0
    while t > 0: pv += c / (1 + y) ** t; tw += t * c / (1 + y) ** t; t -= 1
    pv += 100 / (1 + y) ** yrs; tw += yrs * 100 / (1 + y) ** yrs
    return tw / pv / (1 + y)


def bondtype(h):
    i, n = h.get("instrument_name") or "", h.get("company_name") or ""
    if re.search(r"State Dev|Treasury|GOI Sec|Central Gov", i, re.I): return "State government" if i.startswith("State") else "Treasury bills" if i.startswith("Treasury") else "Central government"
    if i == "Certificate of Deposit": return "Bank certificates of deposit"
    if i == "Commercial Paper": return "Commercial paper"
    if i in ("CBLO", "Corporate Bond Repo", "Repo", "Short Term Deposit", "Fixed Deposits", "Margin Money"): return "Cash and repo"
    if i == "Interest Rate Swap": return "Cash and repo"       # the borrowed side of a swap: it cancels the margin and receivables shown as cash
    if re.search(r"securitised", i, re.I): return "Securitised debt"
    return "Corporate and PSU bonds"


# ---- shares: trailing figures ----
_f = {}
def stock(s):
    """earnings yield, book yield, dividend yield (all as a share of price). Earnings are the last four quarters; a loss counts as a loss, as in NSE's index P/E"""
    if s not in _f:
        j = js(f"{D}/fundamentals/{s}.json", {}) or {}; i = j.get("info") or {}; q = j.get("quarterly_income") or {}; o = {}
        pe, pb, dy, mc = (i.get(k) for k in ("trailingPE", "priceToBook", "dividendYield", "marketCap"))
        px, sh = i.get("currentPrice"), i.get("sharesOutstanding")
        try: t = ttm_eps.ttm(s)
        except Exception: t = None
        ok = t and px and (not (t["own"] and sh and t["own"] * t["eps"] > 0) or 0.6 < t["own"] / t["eps"] * 1e5 / sh < 1.67)
        if ok and -.5 < t["eps"] / px < .5: o["e"] = t["eps"] / px                 # four quarters from the filings, on today's share count and price
        elif isinstance(pe, (int, float)) and pe > 1: o["e"] = 1 / pe
        elif mc:
            ni = [q[k].get("Net Income Common Stockholders") or q[k].get("Net Income") for k in sorted(q)[-4:]]
            if len(ni) == 4 and None not in ni and -.5 < sum(ni) / mc < .2: o["e"] = sum(ni) / mc
        bv = i.get("bookValue")
        if px and isinstance(bv, (int, float)) and isinstance(pb, (int, float)) and pb > 0 and .5 < px / bv / pb < 2 and .05 < px / bv < 200: o["b"] = bv / px     # on today's price
        elif isinstance(pb, (int, float)) and .05 < pb < 200: o["b"] = 1 / pb
        if i: o["d"] = dy if isinstance(dy, (int, float)) and 0 <= dy < 25 else 0
        _f[s] = o
    return _f[s]


def equity(h, S, peers):
    """h = [share no., value, % of fund, ...]"""
    L = [(S[h[i]], h[i + 2]) for i in range(0, len(h), 3)]; T = sum(w for _, w in L)
    if T <= 0: return {}
    o = {"eq": round(T, 1), "n": len(L), "t10": round(sum(sorted((w for _, w in L), reverse=True)[:10]), 1)}
    cap = collections.Counter()
    for s, w in L: cap[s[4] if s[4] in ("L", "M", "S") else "F"] += w
    o["cap"] = [round(cap[k], 1) for k in "LMSF"]
    if T < 20: return o
    I = [(stock(s[3]), w) for s, w in L if s[3]]
    for k, name in (("e", "pe"), ("b", "pb")):
        q = [(x[k], w) for x, w in I if k in x]; t = sum(w for _, w in q); y = sum(v * w for v, w in q)
        if t / T >= .7 and y > 0: o[name] = round(t / y, 2)
    q = [(x["d"], w) for x, w in I if "d" in x]; t = sum(w for _, w in q)
    if t / T >= .7: o["dy"] = round(sum(v * w for v, w in q) / t, 2)
    o["cv"] = round(sum(w for x, w in I if "e" in x) / T * 100)
    q = [(peers[s[3]]["roe"], w) for s, w in L if s[3] in peers and peers[s[3]].get("roe") is not None and abs(peers[s[3]]["roe"]) <= 100]; t = sum(w for _, w in q)
    if t / T >= .7: o["roe"] = round(sum(v * w for v, w in q) / t, 1)
    q = sorted((peers[s[3]]["mc"], w) for s, w in L if s[3] in peers and peers[s[3]].get("mc")); t = sum(w for _, w in q); a = 0
    if t / T >= .7:
        for v, w in q:
            a += w
            if a >= t / 2: o["mc"] = round(v); break           # half of the money is in companies bigger than this
    return o


def debt(H, asof):
    known = unread = m = d = 0.0; mix = collections.Counter()
    for h in H:
        w = h.get("corpus_per") or 0; k = h.get("nature_name")
        if k not in ("DEBT", "CASH"): continue
        t = "Cash and repo" if k == "CASH" else bondtype(h); mix[t] += w
        if t == "Cash and repo": continue
        x = maturity(h.get("company_name") or "", asof)
        if x: y = (x - asof).days / 365.25; known += w; m += w * y; d += w * duration(h["company_name"], h.get("instrument_name") or "", y)
        else: unread += w
    known += max(0, mix["Cash and repo"]); T = known + unread; o = {"mix": [[k, round(v, 1)] for k, v in mix.most_common() if abs(v) >= .05]}
    if T > 0 and known / T >= .75: o.update(mat=round(m / known, 2), dur=round(d / known, 2), rd=round(known / T * 100))
    return o


def main(asof_only=False):
    idx = js(f"{M}/index.json"); rows = {r["c"]: r for r in idx["rows"]}; now = dt.datetime.now(dt.timezone.utc)
    sib = {core(r): r["c"] for r in idx["rows"] if r["p"] == "R" and not r.get("x")}
    X = js(f"{M}/extra.json", {}) or {}; size = X.get("aumc_plan") or {}; ter = X.get("ter") or {}
    peers = {x["s"]: x for x in (js(f"{D}/peers.json", {}) or {}).get("stocks", [])}
    load_nav()
    old = js(f"{M}/aum.json", {}) or {}; F = {c: {k: x[k] for k in ("a", "t", "mg", "mc") if k in x} for c, x in (old.get("f") or {}).items()}
    if os.path.exists(f"{M}/aum.json") and not F: raise SystemExit("aum.json cannot be read: stopped, so that the saved history is not lost")
    Q = js(f"{M}/aum_q.json", {}) or {}; quarters = Q.get("q") or []; QR = Q.get("rows") or {}
    # newest month of shares held, per fund
    HO = {}
    for mo in (js(f"{M}/hold/list.json", []) or [])[:2]:
        J = js(f"{M}/hold/{mo}.json", {}) or {}
        for c, x in (J.get("funds") or {}).items(): HO.setdefault(c, (mo, x["h"], J["stocks"]))
    today = now.strftime("%Y-%m-%d"); ins = {}; nm = 0
    for p in sorted(glob.glob(f"{M}/g/*.json")):
        c = os.path.basename(p)[:-5]; r = rows.get(c); g = js(p)
        if not r or not g: continue
        x = F.setdefault(c, {}); H = g.get("hold") or []; o = {}; asof = None
        big = max((h for h in H if (h.get("corpus_per") or 0) > .5 and (h.get("market_value") or 0) > 0), key=lambda h: h["corpus_per"], default=None)
        if big:
            asof = dt.date.fromisoformat((dt.datetime.fromisoformat(big["portfolio_date"][:19]) + dt.timedelta(hours=5, minutes=30)).date().isoformat())
            x.setdefault("a", {})[asof.isoformat()[:7]] = round(big["market_value"] / big["corpus_per"] * 100, 2); nm += 1
        # manager changes, noted on the day we see them
        names = sorted({m["person_name"].strip() for m in g.get("mgr") or [] if m.get("person_name")})
        if names:
            was = x.get("mg")
            if was and was != names:
                lo = lambda L: {re.sub(r"[^a-z]", "", n.lower()) for n in L}
                ch = [[g.get("at") or today, "in", n] for n in names if re.sub(r"[^a-z]", "", n.lower()) not in lo(was)] + [[g.get("at") or today, "out", n] for n in was if re.sub(r"[^a-z]", "", n.lower()) not in lo(names)]
                if ch: x["mc"] = (x.get("mc") or []) + ch
            x["mg"] = names
        # expense ratio, last figure of each month
        t = ter.get(re.sub(r"[^a-z0-9]", "", r["n"].lower()))
        if t and (t.get("D") is not None or t.get("R") is not None): x.setdefault("t", {})[today[:7]] = [t.get("D"), t.get("R")]
        if not asof: ins[c] = o; continue
        if c in HO and not re.search(r"arbitrage", r["k"], re.I): o.update(equity(HO[c][1], HO[c][2], peers))
        db = sum(h.get("corpus_per") or 0 for h in H if h.get("nature_name") in ("DEBT", "CASH"))
        if re.match(r"Debt|Index Funds - Debt", r["k"]) or (db >= 40 and not re.search(r"arbitrage", r["k"], re.I)): z = debt(H, asof); o.update(z)
        if "mix" in o and not re.match(r"Debt|Index Funds - Debt", r["k"]): del o["mix"]
        o["ho"] = asof.isoformat(); ins[c] = o
    # flows
    for c, x in F.items():
        r = rows.get(c)
        if not r: continue
        s = sib.get(core(r)); a, b = size.get(c) or 0, size.get(s) or 0; w = a / (a + b) if a + b else 1
        A = x.get("a") or {}; ms = sorted(A)[-KEEP:]; x["a"] = {m: A[m] for m in ms}; o = ins.setdefault(c, {}); x["f"] = {}
        for m in ms:
            p = before(m, 1)
            if p not in A or NOFLOW.search(r["k"]): continue
            q = growth(c, s, w, lambda z: (lambda i, j: j / i if i and j else None)(nav(z, eom(p)), nav(z, eom(m))))
            if q: x["f"][m] = round(A[m] - A[p] * q, 2)
        if ms:
            m = ms[-1]; p = before(m, 1); o["a"] = round(A[m], 1); o["am"] = m
            if p in A and A[p] >= 10:
                o["g1"] = round((A[m] / A[p] - 1) * 100, 2)
                if m in x["f"]: o["f1"] = round(x["f"][m], 1); o["o1"] = round(x["f"][m] / A[p] * 100, 2)
        if c in QR:
            V = {q: v / 100 for q, v in zip(quarters, QR[c]) if v}; x["q"] = {q: round(v, 1) for q, v in V.items()}; x["qf"] = {}
            for q in V:
                p = before(q, 3)
                if p not in V or NOFLOW.search(r["k"]): continue
                k = growth(c, s, w, lambda z: (lambda i, j: j / i if i and j else None)(qavg(z, p), qavg(z, q)))
                if k: x["qf"][q] = round(V[q] - V[p] * k, 1)
            L = sorted(V)
            if L:
                q = L[-1]; o["qa"] = q
                for n, k in ((4, "12"), (12, "36")):
                    p = before(q, 3 * n); need = [before(q, 3 * i) for i in range(n)]
                    if V.get(p, 0) >= 10:
                        o["g" + k] = round((V[q] / V[p] - 1) * 100, 1)
                        if all(z in x["qf"] for z in need): o["f" + k] = round(sum(x["qf"][z] for z in need)); o["o" + k] = round(o["f" + k] / V[p] * 100, 1)
    st = now.strftime("%Y-%m-%d %H:%M")
    json.dump({"at": st, "q": quarters, "f": F}, open(f"{M}/aum.json", "w"), separators=(",", ":"))
    json.dump({"at": st, "rows": {c: o for c, o in ins.items() if o}}, open(f"{M}/ins.json", "w"), separators=(",", ":"))
    n = lambda k: sum(1 for o in ins.values() if k in o)
    LOG.append(f"{len(ins)} funds; month-end size read for {nm}, one-month flow {n('f1')}, one-year flow {n('f12')}; P/E {n('pe')}, P/B {n('pb')}, cap split {n('cap')}, bond maturity {n('mat')}; quarters saved {len(quarters)}; manager changes noted {sum(len(x.get('mc') or []) for x in F.values())}")


if __name__ == "__main__":
    try: main()
    except BaseException as e:
        import traceback; LOG.append("ERROR " + traceback.format_exc()[-500:]); raise
    finally:
        open(f"{M}/ins_log.txt", "w").write(dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC\n") + "\n".join(LOG) + "\n"); print("\n".join(LOG))
