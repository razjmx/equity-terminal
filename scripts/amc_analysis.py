"""AMC analysis page (MF, #/amc): flexi, multi, focused and large & mid cap funds of every AMC, Regular plan, at each quarter end. No downloads.
Reads data/mf/index.json (fund list), data/mf/nav (daily NAVs), data/mf/hold/*.json (month-end holdings), data/mf/amc_alloc.csv (splits typed in from our own sheet), data/index_long (index total returns), data/mf/comps and data/mf/roll (10-year returns).
Writes data/mf/amc.json {"at", "q": [quarter ends, newest first], "p": [periods], "ix": {name: {quarter: [return per period]}}, "y": {year: [to, AMCs, flexi ahead, average flexi, average multi, Nifty 500, Nifty 100, Midcap 150, Smallcap 250]},
  "f": [{c code, n name, a AMC, k type, i start date, w [large, mid, small, other shares, cash and debt] average of the splits we have,
         q: {quarter: {r [return per period], m [return of the same mix in index funds, per period], w [large, mid, small, debt, cash and others], s "sheet" or the holdings date}}}]}
Returns over 1 year are a year's rate (365 days). Size list: AMFI's method rebuilt (average market value over the half-year before; top 100 large, next 150 mid), from NSE companies only."""
import bisect, calendar, csv, datetime as dt, glob, json, os

OUT = "data/mf/amc.json"; E0 = dt.date(2000, 1, 1); FIRST = "2025-12-31"
CAT = {"Flexi Cap Fund": "Flexi", "Multi Cap Fund": "Multi", "Focused Fund": "Focused", "Large & Mid Cap Fund": "Large & Mid"}
P = [("YTD", None), ("1M", 1), ("3M", 3), ("6M", 6), ("1Y", 12), ("2Y", 24), ("3Y", 36), ("5Y", 60), ("7Y", 84), ("10Y", 120)]
IX = {"N500": ("NIFTY500_TRI", "Nifty 500"), "L": ("NIFTY100_TRI_est", "Nifty 100"), "M": ("NIFTYMID150_TRI_est", "Nifty Midcap 150"), "S": ("NIFTYSML250_TRI_est", "Nifty Smallcap 250")}
CASH = .06                                                     # a year's return assumed on cash and debt
NAME = {"Aditya Birla Sun Life": "Aditya Birla", "Canara Robeco": "Canara Rob", "Franklin Templeton": "Franklin", "ICICI Prudential": "ICICI Pru", "JM Financial": "JM", "Kotak Mahindra": "Kotak", "PPFAS": "Parag Parikh", "quant": "Quant", "WhiteOak Capital": "WhiteOak", "ASK MUTUAL FUND": "ASK"}


def rd(p, d=None):
    try: return json.load(open(p))
    except Exception: return d


def num(d): return (d - E0).days


def back(d, m):
    y, k = divmod(d.year * 12 + d.month - 1 - m, 12); return dt.date(y, k + 1, min(d.day, calendar.monthrange(y, k + 1)[1]))


def at(L, d, gap=10):
    """last (day, value) on or before d"""
    k = num(d); i = bisect.bisect_right(L, (k, 9e99)) - 1; return L[i] if i >= 0 and k - L[i][0] < gap else None


def start(q, m):
    """the month end m months before the quarter end q (None: the last day of the year before)"""
    s = dt.date(q.year - 1, 12, 31) if m is None else back(q, m); return dt.date(s.year, s.month, calendar.monthrange(s.year, s.month)[1])


def ret(L, q, m, grow=False):
    """% return to q over m months (None: this calendar year), a year's rate beyond 12 months"""
    s = start(q, m); a, b = at(L, s), at(L, q)
    if not a or not b or not a[1]: return None
    g = b[1] / a[1]
    return g if grow else round(((g ** (365 / (q - s).days) if m and m > 12 else g) - 1) * 100, 4)


def size_list(stocks, a, b):
    """{symbol: L, M or S} by average market value between two dates"""
    O, now = [], []
    for x in stocks:
        if not x.get("mc") or not x.get("px"): continue
        try: R = [(r["Date"][:10], float(r["Close"])) for r in csv.DictReader(open(f"data/prices/{x['s']}.csv")) if r["Close"]]
        except Exception: continue
        v = [c for d, c in R if a <= d <= b]
        (O if v else now).append((x["mc"] / R[-1][1] * sum(v) / len(v) if v else x["mc"], x["s"]))
    O.sort(reverse=True); big, mid = O[99][0], O[249][0]
    C = {s: "L" if i < 100 else "M" if i < 250 else "S" for i, (_, s) in enumerate(O)}
    C.update({s: "L" if m >= big else "M" if m >= mid else "S" for m, s in now}); return C            # listed after that half-year: by today's value


def main():
    R = rd("data/mf/index.json")["rows"]; F, twins = {}, {}
    for r in R:
        k = r["k"].replace("Equity Scheme - ", "")
        if k not in CAT: continue
        key = (r["a"], r["n"].lower()); twins.setdefault(key, []).append(str(r["c"]))
        if r["p"] == "R":
            a = NAME.get(r["a"]) or NAME.get(r["a"].replace(" Mutual Fund", "")) or r["a"].replace(" Mutual Fund", ""); F.setdefault(key, []).append({"c": str(r["c"]), "n": r["n"], "a": a, "k": CAT[k], "i": r.get("inc"), "q": {}})
    want = {f["c"] for L in F.values() for f in L}; N = {}
    for p in glob.glob("data/mf/nav/*.json"):
        z = rd(p)
        for c in want & set(z["s"]): N.setdefault(c, []).extend((a, b) for a, b in zip(z["d"], z["s"][c]) if b)
    for L in N.values(): L.sort()
    def grew(f, since):
        L = N.get(f["c"]) or []; i = bisect.bisect_left(L, (since, 0)); return L[-1][1] / L[i][1] if i < len(L) else 0
    known = {r["code"] for r in csv.DictReader(open("data/mf/amc_alloc.csv"))}
    for key, L in F.items():                                                                      # a few funds have payout options saved beside the growth option: the one in our sheet, else the one that grew most
        since = max((N[f["c"]][0][0] for f in L if f["c"] in N), default=0); F[key] = max(L, key=lambda f: (f["c"] in known, grew(f, since)))
    N = {f["c"]: N[f["c"]] for f in F.values() if f["c"] in N}
    X = {}; live = rd("data/nse_indices_hist.json"); LD = [num(dt.date.fromisoformat(d)) for d in live["dates"]]
    for k, (f, nm) in IX.items():
        L = sorted((num(dt.date.fromisoformat(r["Date"])), float(r["Close"])) for r in csv.DictReader(open(f"data/index_long/{f}.csv"))); V = dict(zip(LD, live["idx"][nm])); e, v = L[-1]
        if V.get(e): L += [(d, v * V[d] / V[e]) for d in LD if d > e and V[d]]                       # after the history's last day: the index's own moves (without its dividends, a few days)
        X[k] = L
    newest = max(max(d for d, _ in L) for L in N.values()); Q, q = [], dt.date.fromisoformat(FIRST)
    while num(q) <= newest: Q.append(q); q = back(dt.date(q.year, q.month, 1), -3); q = dt.date(q.year, q.month, calendar.monthrange(q.year, q.month)[1])
    Q = [q for q in Q[::-1] if sum(bool(at(L, q, 5)) for L in N.values()) > .6 * len(N)][:12]          # a quarter shows when most funds have a NAV for its last days
    typed = {(r["code"], r["quarter"]): [float(r[k]) if r[k] else None for k in ("large", "mid", "small", "debt", "cash")] for r in csv.DictReader(open("data/mf/amc_alloc.csv"))}
    stocks = rd("data/peers.json")["stocks"]; H, lists = {}, {}
    for p in sorted(glob.glob("data/mf/hold/20*.json")):
        h = rd(p); m = os.path.basename(p)[:7]; y = int(m[:4]); half = (f"{y}-01-01", f"{y}-06-30") if int(m[5:]) > 6 else (f"{y - 1}-07-01", f"{y - 1}-12-31")
        if half not in lists: lists[half] = size_list(stocks, *half)
        H[m] = (h, lists[half])

    def split(f, m):
        h, C = H[m]; z = next((h["funds"][c] for c in twins[f] if c in h["funds"]), None)
        if not z or z.get("cut"): return None                                                     # only the biggest holdings were saved that month
        w = {"L": 0, "M": 0, "S": 0, "O": 0}
        for i, _, pct in zip(*[iter(z["h"])] * 3):
            s = h["stocks"][i]; k = C.get(s[3]) if s[3] else None; w[k or (s[4] if s[4] in w else "O")] += pct
        return [w["L"], w["M"], w["S"], w["O"], 100 - sum(w.values())], h["asof"]

    comps = {os.path.basename(p)[:7]: rd(p) for p in glob.glob("data/mf/comps/20*.json")}
    ten = {m: {z[0]: z[6][c["keys"].index("y10")] for z in c["rows"]} for m, c in comps.items()}
    for key, f in F.items():
        L = N.get(f["c"]); roll = None; W = []
        if not L: continue
        for q in Q:
            qs = q.isoformat()
            if not at(L, q, 6): continue
            r = [ret(L, q, m) for _, m in P]
            if r[1] is None and r[2] is None and not (f["c"], qs) in typed: continue
            if r[9] is None:
                r[9] = ten.get(qs[:7], {}).get(f["c"])
                if r[9] is None:
                    roll = roll if roll is not None else rd(f"data/mf/roll/{f['c']}.json", {}); w = roll.get("w10") or {}
                    r[9] = next((v for d, v in zip(w.get("d") or [], w.get("v") or []) if 0 <= num(q) - d <= 3), None)
            o = {"r": r}; t = typed.get((f["c"], qs))
            if t: o["w"], o["s"] = t, "sheet"; W.append([t[0] or 0, t[1] or 0, t[2] or 0, 0, max(0, 100 - sum(x or 0 for x in t[:3]))])
            else:
                s = next((z for z in (split(key, m) for m in (qs[:7], back(q, 1).isoformat()[:7], back(q, -1).isoformat()[:7], back(q, -2).isoformat()[:7]) if m in H) if z), None)      # the quarter's own month, else the month before, else the next one or two
                if s: o["w"], o["s"] = [round(x, 2) for x in s[0][:3]] + [None, round(s[0][3] + s[0][4], 2)], s[1]; W.append(s[0])
            f["q"][qs] = o
        if not W: continue
        w = f["w"] = [round(sum(z[i] for z in W) / len(W), 1) for i in range(5)]
        for qs, o in f["q"].items():                                                              # the same mix held in index funds over the same time
            q = dt.date.fromisoformat(qs); M = []
            for i, (_, m) in enumerate(P):
                if o["r"][i] is None: M.append(None); continue
                g = [ret(X[k], q, m, True) for k in ("L", "M", "S", "N500")]; d = (q - start(q, m)).days
                if None in g: M.append(None); continue
                t = sum(a * b for a, b in zip(w[:4], g)) / sum(w) + w[4] / sum(w) * (1 + CASH) ** (d / 365); M.append(round(((t ** (365 / d) if m and m > 12 else t) - 1) * 100, 2))
            o["m"] = M
    ix = {k: {q.isoformat(): [ret(L, q, m) for _, m in P] for q in Q} for k, L in X.items()}
    ix["FIX"] = {}
    for q in Q:                                                                                   # what a multi cap fund must hold at least, the rest in large: 50% large, 25% mid, 25% small
        row = []
        for _, m in P:
            g = [ret(X[k], q, m, True) for k in "LMS"]; d = (q - start(q, m)).days
            t = None if None in g else .5 * g[0] + .25 * g[1] + .25 * g[2]; row.append(None if t is None else round(((t ** (365 / d) if m and m > 12 else t) - 1) * 100, 4))
        ix["FIX"][q.isoformat()] = row
    K = list(CAT.values()); G = sorted((f for f in F.values() if f["q"]), key=lambda f: (f["a"].lower(), K.index(f["k"])))
    Y, pair = {}, {}
    for f in G:
        if f["k"] in ("Flexi", "Multi"): pair.setdefault(f["a"], {}).setdefault(f["k"], f["c"])
    for y in range(Q[0].year, Q[0].year - 8, -1):                                                  # year by year, only AMCs that had both funds all year; the newest year runs to the newest quarter
        q = Q[0] if y == Q[0].year else dt.date(y, 12, 31); s = dt.date(y - 1, 12, 31); g = lambda L: (lambda a, b: (b[1] / a[1] - 1) * 100 if a and b else None)(at(L, s, 5), at(L, q, 5))
        Z = [(g(N[p["Flexi"]]), g(N[p["Multi"]])) for p in pair.values() if len(p) == 2 and p["Flexi"] in N and p["Multi"] in N]; Z = [z for z in Z if None not in z]; i = {k: g(L) for k, L in X.items()}
        if len(Z) >= 5: Y[str(y)] = [q.isoformat(), len(Z), sum(a > b for a, b in Z), round(sum(a for a, _ in Z) / len(Z), 2), round(sum(b for _, b in Z) / len(Z), 2)] + [round(i[k], 2) for k in ("N500", "L", "M", "S")]
    json.dump({"at": (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=5, minutes=30)).strftime("%Y-%m-%d %H:%M"), "q": [q.isoformat() for q in Q], "p": [p for p, _ in P], "ix": ix, "y": Y, "f": G}, open(OUT, "w"), separators=(",", ":"), ensure_ascii=False)
    print(f"AMC analysis: {len(G)} funds of {len({f['a'] for f in G})} AMCs, quarters {[q.isoformat() for q in Q]}")
    for q in Q: o = [f["q"][q.isoformat()] for f in G if q.isoformat() in f["q"]]; print(f"  {q}: {len(o)} funds, {sum(z.get('s') == 'sheet' for z in o)} splits from the sheet, {sum('w' in z and z['s'] != 'sheet' for z in o)} from holdings, {sum('w' not in z for z in o)} without, size {os.path.getsize(OUT) // 1024} KB")


if __name__ == "__main__": main()
