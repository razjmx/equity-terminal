"""Result scans page: one file for each of the last 8 quarters, from the quarterly results already collected from NSE. No downloads.
Reads data/nsefin (totals), data/nsefin_x and data/nsefin_h (full profit and loss), data/results/docs/*.json (when each result was announced) and data/prices.
Writes data/results/YYYY-MM.json {"q", "f": [field names], "s": {SYM: {a filed at, r announced at, k kind (std, bank, fin), b basis C or S, c [[this quarter, quarter before, year ago] per field] in Rs crore (EPS in Rs),
  o the same for standalone (total income, profit before tax, net profit, EPS), hs / hp = sales / profit are the highest of this many quarters, mv price move % after the announcement, z 1 = figures look odd, y 1 = NSE has no figures, sales and net profit are Yahoo's}}}
and data/results/index.json {"at", "q": [[quarter, companies]]}"""
import bisect, csv, datetime as dt, glob, json, os

OUT, KEEP = "data/results", 8
F = ["rev", "inc", "cogs", "emp", "oexp", "ebitda", "oth", "fin", "dep", "exc", "pbt", "tax", "pat", "eps", "nii", "opx", "prov"]
O = ["inc", "pbt", "pat", "eps"]


def rd(p):
    try: return json.load(open(p))
    except Exception: return {}


def when(s, f="%d-%b-%Y %H:%M"):
    try: return dt.datetime.strptime(s.strip(), f).strftime("%Y-%m-%d %H:%M")
    except Exception: return None


def back(d, n):
    """the quarter end n quarters before d"""
    y, m = int(d[:4]), int(d[5:7]) - 3 * n
    while m <= 0: y, m = y - 1, m + 12
    return f"{y}-{m:02d}-{ {3: 31, 6: 30, 9: 30, 12: 31}[m] }"


def cr(v, k):
    if v is None: return None
    if k == "eps": return round(v, 2)
    v /= 100; return round(v, 2 if abs(v) < 100 else 1)


def trio(Q, d, keys):
    c = [[cr((Q.get(x) or {}).get(k), k) for x in (d, back(d, 1), back(d, 4))] for k in keys]
    return [v if v[0] is not None else 0 for v in c]


def first_filed(f):
    """{quarter end: earliest filing time} from NSE's raw list, which only the results job has"""
    out = {}
    L = rd(f"data/nsefin_raw/{f}")
    for r in L if isinstance(L, list) else []:
        d, a = when(r.get("gfrQuaterEnded") or "", "%d %b %Y"), when(r.get("gfSystym") or "")
        if d and a and a < out.get(d[:10], "9"): out[d[:10]] = a
    return out


def yahoo(s):
    """{quarter: (sales, net profit)} in Rs lakh from Yahoo's quarterly statement, for companies NSE's own feed leaves out. Only these two: the others often differ from the filings"""
    try: t = json.load(open(f"data/statements/{s.replace('&', '_')}.json"))["quarterly_income"]; R = dict(t["rows"]); a, b = R.get("Total Revenue") or [], R.get("Net Income Including Noncontrolling Interests") or []
    except Exception: return {}
    return {d: ((a[i] / 1e5) if i < len(a) and a[i] is not None else None, b[i] / 1e5) for i, d in enumerate(t["dates"]) if i < len(b) and b[i] is not None}


PX = {}
def move(f, at):
    """% change from the last close before the announcement to the first close after it; announced up to 15:20 counts as the same day"""
    if f not in PX:
        try:
            R = [(r["Date"][:10], float(r["Close"])) for r in csv.DictReader(open(next(p for p in (f"data/prices/{f}.csv", f"data/prices/{f.replace(chr(95), chr(38))}.csv") if os.path.exists(p)))) if r.get("Close")]; PX[f] = ([d for d, _ in R], [c for _, c in R])
        except Exception: PX[f] = ([], [])
    D, C = PX[f]; i = bisect.bisect_left(D, at[:10])
    if i < len(D) and D[i] == at[:10] and at[11:16] > "15:20": i += 1
    return round((C[i] / C[i - 1] - 1) * 100, 1) if 0 < i < len(D) and C[i - 1] and (dt.date.fromisoformat(D[i]) - dt.date.fromisoformat(at[:10])).days <= 7 else None


def main():
    lend = {x["s"] for x in rd("data/peers.json").get("stocks", []) if x.get("type") == "financial"}; finsec = {x["s"] for x in rd("data/peers.json").get("stocks", []) if x.get("sec") == "Financial Services"}; money = {x["s"] for x in rd("data/peers.json").get("stocks", []) if str(x.get("ind") or "").startswith(("Bank", "Insurance", "Credit", "Mortgage"))}
    files = sorted(os.path.basename(p) for p in glob.glob("data/nsefin/*.json")); S = {}; cnt = {}
    for f in files:
        n, x, h = rd(f"data/nsefin/{f}"), rd(f"data/nsefin_x/{f}"), rd(f"data/nsefin_h/{f}"); b = n.get("basis"); Q = {}
        if not n.get("q"): continue
        for src in (h, x):
            if src.get("basis") == b and src.get("unit", "lakh") == n.get("unit"):
                for q in src.get("q", []): Q[q["d"]] = dict(q)
        for q in n["q"]:                                                                        # NSE's own totals win over the figures read from the file
            o = Q.setdefault(q["d"], {"d": q["d"]}); o.update({k: q[k] for k in ("inc", "pbt", "pat", "eps") if q.get(k) is not None})
        S[f[:-5]] = (n["symbol"], b, Q, {q["d"]: q for q in n.get("standalone") or []}, {d: when(a) for d, a in (x.get("src") or {}).items()}, {q["d"] for q in n["q"]})
        for q in n["q"]: cnt[q["d"]] = cnt.get(q["d"], 0) + 1
    byname = {v[0]: v for v in S.values()}; names = sorted({x["s"] for x in rd("data/peers.json").get("stocks", [])}); YH = {}
    if len(S) < 500: raise SystemExit(f"only {len(S)} companies with results: files kept as they are")
    days = sorted((d for d in cnt if d[5:] in ("03-31", "06-30", "09-30", "12-31")), reverse=True)[:KEEP]; os.makedirs(OUT, exist_ok=True); idx, log = [], []
    for d in days:
        p = f"{OUT}/{d[:7]}.json"; old = rd(p).get("s", {}); docs = rd(f"{OUT}/docs/{d[:7]}.json").get("s", {}); R = {}
        for f, (s, b, Q, st, src, listed) in S.items():
            if d not in listed: continue
            q = Q[d]; r = {"b": "C" if b == "consolidated" else "S"}
            r["a"] = min((a for a in (src.get(d), first_filed(f + ".json").get(d), (old.get(s) or {}).get("a")) if a), default=None); r["r"] = (docs.get(s) or {}).get("r")
            odd = not q.get("rev") or not q.get("inc") or (s in finsec and (q.get("fin") or 0) > .2 * q["inc"])
            k = r["k"] = "bank" if q.get("nii") is not None else "fin" if q.get("kind") == "bank" or s in lend or (odd and s in finsec) else "std"
            r["c"] = trio(Q, d, F)
            if k != "std":
                for z in ("ebitda", "cogs"): r["c"][F.index(z)] = 0                              # operating profit before interest means nothing for a lender
            if d in st: r["o"] = trio(st, d, O)
            key = "rev" if k == "std" and q.get("rev") is not None else "inc"; past = [back(d, i) for i in range(1, 60)]
            for w, z in (("hs", key), ("hp", "pat")):
                n = 0
                for y in past:
                    v = (Q.get(y) or {}).get(z)
                    if v is None or v >= (q.get(z) or 0): break
                    n += 1
                if n >= 7 and (q.get(z) or 0) > 0 and (Q.get(past[n]) or {}).get(z) is None: r[w] = n + 1     # higher than every earlier quarter we hold, and at least 7 of them
            a = r["c"][F.index(key)]
            if a and any(v and v > 1 and (a[0] / v > 40 or a[0] / v < 1 / 40) for v in a[1:]): r["z"] = 1
            e = r["c"][F.index("pat")]
            if a and e and a[0] and a[0] > 1 and abs(e[0]) > 20 * abs(a[0]): r["z"] = 1
            r["mv"] = move(f, r["r"]) if r["r"] else None
            R[s] = {z: v for z, v in r.items() if v is not None}
        nse = len(R)
        for s in names:
            if s in R: continue
            if s not in YH: YH[s] = yahoo(s)
            Y = YH[s]
            if d not in Y: continue
            own = byname[s][2] if s in byname and byname[s][1] == "consolidated" else {}; w = []
            for x in (d, back(d, 1), back(d, 4)): q = own.get(x) or {}; w.append(Y.get(x) or (q.get("rev"), q.get("pat")))
            c = [0] * len(F); lender = s in lend or s in money
            if not lender and w[0][0] is not None: c[F.index("rev")] = [cr(z[0], "rev") for z in w]
            c[F.index("pat")] = [cr(z[1], "pat") for z in w]; a = (docs.get(s) or {}).get("r"); v = {"b": "", "k": "fin" if lender else "std", "c": c, "y": 1, "r": a, "mv": move(s.replace("&", "_"), a) if a else None}
            R[s] = {z: y for z, y in v.items() if y is not None}
        t = json.dumps({"q": d, "f": F, "s": dict(sorted(R.items()))}, separators=(",", ":"))
        if t != (open(p).read() if os.path.exists(p) else ""): open(p, "w").write(t)
        idx.append([d, len(R)]); log.append(f"{d}: {len(R)} companies, {len(R) - nse} of them from Yahoo ({sum(x['k'] != 'std' for x in R.values())} lenders and insurers, {sum('o' in x for x in R.values())} with both versions), {sum(x.get('mv') is not None for x in R.values())} with a price move, {sum('z' in x for x in R.values())} look odd, {len(t) // 1024} KB")
    json.dump({"at": (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=5, minutes=30)).strftime("%Y-%m-%d %H:%M"), "q": idx}, open(f"{OUT}/index.json", "w"), separators=(",", ":"))
    print("\n".join(log))


if __name__ == "__main__": main()
