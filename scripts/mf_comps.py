"""Monthly Comps: the month-end return comparison of every regular growth plan, laid out like the team's Excel workbook (one sheet per category).
fetch_mf.py calls it in its FULL run, while every fund's complete NAV history is in memory:
    c = Comps(OUT, LOG);  c.add(scheme, points)  for every scheme;  c.save(index rows)  at the end.
Writes data/mf/comps/<YYYY-MM>.json for the last finished month, any of the 2 months before it that are missing, and comps/list.json.
A month that is already saved and no longer the latest is left alone, so funds that merge or close later stay in the old months.
To rebuild all three, run with COMPS_REDO=1.

How the numbers are worked out (checked against the September 2026 workbook):
  month-end to month-end    1, 3, 6 months ... 10 years start at the same month's last day; the NAV used is that day's or the last one before it
  over 1 year               CAGR on the days between the two NAV dates; up to 1 year: plain return, or x 365/days on the debt and arbitrage sheets
  rolling returns (RR)      one window ends on every NAV date of the last 5 years (3-year RR), 10 years (5-year RR), 3 years (6-month and 1-year RR) or
                            1 year (1-week to 3-month RR). Blank when the fund is younger than those 5, 10, 3 or 1 years
  SIP                       same amount on the first NAV date of every month, XIRR to the month end
  calendar years            31 December to 31 December
Index rows (Nifty TRI, gold, G-Sec) are worked out here from index-fund NAVs, see INDEX. CRISIL indices cannot be worked out that way.
data/mf/comps_ref.json (optional) holds the sheet of the sector, overseas and fund-of-funds schemes, and launch dates older than the NAV history (April 2006)."""
import bisect, datetime as dt, json, math, os, re, statistics

EPOCH = dt.date(2000, 1, 1)
DEBT = "Debt"; EQ = "Equity"; HY = "Hybrid"; OT = "Overseas, FoF and others"
# id, tab name, family, layout, category regex (on the joined category name)
SHEETS = [
    ("large", "Large Cap", EQ, "eq", r"^Equity Scheme - Large Cap"),
    ("mid", "Mid Cap", EQ, "eq", r"^Equity Scheme - Mid Cap"),
    ("lm", "Large & Mid", EQ, "eq", r"^Equity Scheme - Large & Mid"),
    ("small", "Small Cap", EQ, "eq", r"^Equity Scheme - Small Cap"),
    ("flexi", "Flexi Cap", EQ, "eq", r"^Equity Scheme - Flexi"),
    ("multi", "Multi Cap", EQ, "eq", r"^Equity Scheme - Multi Cap"),
    ("elss", "ELSS", EQ, "eq", r"^Equity Scheme - ELSS"),
    ("focused", "Focused", EQ, "eq", r"^Equity Scheme - Focused"),
    ("bank", "Bank & Financial Services", EQ, "eq", None),
    ("infra", "Infrastructure", EQ, "eq", None),
    ("pharma", "Pharma & Healthcare", EQ, "eq", None),
    ("tech", "Technology", EQ, "eq", None),
    ("cons", "Consumption", EQ, "eq", None),
    ("mnc", "MNC", EQ, "eq", None),
    ("mfg", "Manufacturing", EQ, "eq", None),
    ("value", "Value", EQ, "eq", r"^Equity Scheme - Value"),
    ("divy", "Dividend Yield", EQ, "eq", r"^Equity Scheme - Dividend"),
    ("contra", "Contra", EQ, "eq", r"^Equity Scheme - Contra"),
    ("agg", "Aggressive Hybrid", HY, "eqd", r"^Hybrid Scheme - Aggressive"),
    ("baf", "Balanced", HY, "hy", r"^Hybrid Scheme - (Dynamic|Balanced)"),
    ("esf", "Equity Savings", HY, "hy", r"^Hybrid Scheme - Equity Sav"),
    ("arb", "Arbitrage", HY, "arb", r"^Hybrid Scheme - Arbitrage"),
    ("maaf", "Multi Asset", HY, "hy", r"^Hybrid Scheme - Multi Asset"),
    ("chf", "Conservative Hybrid", HY, "hy", r"^Hybrid Scheme - Conservative"),
    ("on", "Overnight", DEBT, "on", r"Overnight"),
    ("liq", "Liquid", DEBT, "liq", r"^Debt Scheme - Liquid|^Income.* - Liquid"),
    ("usd", "Ultra Short", DEBT, "liq", r"Ultra Short (Duration|Term)|Ultra Short$"),
    ("mm", "Money Market", DEBT, "mm", r"Money Market"),
    ("low", "Low Duration", DEBT, "mm", r"Low Duration|Ultra Short to Short"),
    ("short", "Short Duration", DEBT, "debt", r"- Short (Duration|Term)"),
    ("bpsu", "Banking & PSU", DEBT, "debt", r"Banking and PSU"),
    ("corp", "Corporate Bond", DEBT, "debt", r"Corporate Bond"),
    ("gilt", "Gilt", DEBT, "debt", r"- Gilt Fund$"),
    ("dyn", "Dynamic Bond", DEBT, "debt", r"^(Debt|Income).* - Dynamic"),
    ("med", "Medium Duration", DEBT, "debt", r"- Medium (Duration|Term)"),
    ("medl", "Medium to Long", DEBT, "debt", r"- Medium to Long"),
    ("long", "Long Duration", DEBT, "debt", r"- Long (Duration|Term)"),
    ("gilt10", "Gilt 10 Year", DEBT, "debt", r"10[- ]year"),
    ("credit", "Credit Risk", DEBT, "debt", r"Credit Risk"),
    ("float", "Floater", DEBT, "debt", r"Float"),
    ("tmf", "Target Maturity", DEBT, "tmf", None),
    ("intl", "International", OT, "fof", None),
    ("gold", "Gold & Silver", OT, "fof", None),
    ("dfof", "Domestic FoF", OT, "fof", None),
    ("bbf", "Bharat Bond FoF", OT, "tmf", None),
    ("odebt", "Overseas Debt", OT, "debt", None),
    ("child", "Children's", OT, "fof", r"Child"),
    ("ret", "Retirement", OT, "fof", r"Retirement"),
]
ANN = {"arb", "on", "liq", "mm", "debt", "tmf"}        # layouts whose returns up to 1 year are annualised
SECTOR = [("bank", r"\bbank|financial serv|\bbfsi\b"), ("infra", r"infra|economic reform|\bt\.?i\.?g\.?e\.?r\b"), ("pharma", r"pharma|health|life ?science|\bp\.?h\.?d\b"),
          ("tech", r"technolog|digital|teck|\binfotech"), ("cons", r"consum|\bfmcg\b"), ("mnc", r"\bmnc\b|multi ?national"), ("mfg", r"manufactur|make in india")]
REGION = [("Global commodity funds", r"gold|mining|commodit|agri|energy|natural res"), ("China Domiciled Funds", r"china|hang ?seng|taiwan"), ("Europe Domiciled Funds", r"europe"),
          ("Asia and EM Funds", r"asia|asean|emerging|japan|brazil|\bem\b"), ("US Domiciled Funds", r"\bus\b|u\.s\.|\busa\b|nasdaq|s&p ?500|s ?& ?p|nyse|fang|america|dow jones"),
          ("Global Funds", r"global|world|developed|international|overseas|blockchain|artificial")]
ABROAD = [("US Domiciled Funds", r"\bus\b|nasdaq|s&p ?500|nyse|fang"), ("Asia and EM Funds", r"japan|taiwan|asian|asean|hang ?seng"), ("China Domiciled Funds", r"china"), ("Global Funds", r"\bmsci (world|eafe)|developed world|overseas")]     # Indian-registered funds that invest abroad but are filed as thematic or index funds
IMATURE = re.compile(r"\b(20[2-4]\d)\b")

# numbers of one fund, in this order, in the saved file
KEYS = ["mtd", "qtd", "ytd", "d1", "d3", "w1", "w2", "m1", "m3", "m6", "y1", "y2", "y3", "y5", "y7", "y10", "inc",
        "c0", "c1", "c2", "c3", "c4", "c5"]
RR = [("rw1", 7, 1, 1), ("rw2", 14, 1, 1), ("rm1", -1, 1, 1), ("rm3", -3, 1, 1), ("rm6", -6, 3, 1), ("ry1", -12, 3, 1), ("ry3", -36, 5, 3), ("ry5", -60, 10, 5)]   # key, window (days, or -months), years in which the windows end, years of the window
for k, *_ in RR: KEYS += [k + "x", k + "n", k + "a"]
SIPS = [("s1", 12), ("s3", 36), ("s5", 60), ("s7", 84), ("s10", 120), ("si", 0)]
KEYS += [k for k, _ in SIPS] + ["sd", "sh"]
RRUSE = {"eq": {"ry3", "ry5"}, "eqd": {"ry3", "ry5"}, "hy": {"ry3", "ry5"}, "arb": {"rm6", "ry1", "ry3", "ry5"}, "on": {"ry3", "ry5"}, "liq": {"rw1", "rw2", "rm1"},
         "mm": {"rw2", "rm1", "rm3"}, "debt": {"ry3"}, "tmf": {"ry3"}, "fof": {"ry3"}}
RF = 6.5
VER = 10          # raise it when a formula or a sheet changes: saved months of an older version are then rebuilt while their NAVs are at hand


def month_end(y, m):
    y, m = y + (m - 1) // 12, (m - 1) % 12 + 1
    return dt.date(y + (m == 12), m % 12 + 1, 1) - dt.timedelta(days=1)


def before(d, months):
    """the month end so many months before the month end d"""
    return month_end(d.year, d.month - months)


def shift(d, months):
    e = month_end(d.year, d.month - months)
    return dt.date(e.year, e.month, min(d.day, e.day))


def xirr(cf):
    """cf: [(days from the first one, amount)]. Returns % a year, or None"""
    f = lambda r: sum(a / (1 + r) ** (d / 365) for d, a in cf)
    lo, hi = -0.99, 10.0
    if f(lo) * f(hi) > 0: return None
    for _ in range(60):
        m = (lo + hi) / 2
        if f(lo) * f(m) <= 0: hi = m
        else: lo = m
    return (lo + hi) / 2 * 100


def measure(pts, asof, layout, launch=None, late=False):
    """every number of one fund for one month end; None when it has no NAV in the last 7 days of the month"""
    ds = [d for d, _ in pts]; vs = [v for _, v in pts]
    n = bisect.bisect_right(ds, asof)
    if n < 2 or (asof - ds[n - 1]).days > 7: return None
    if n > 40 and len(set(vs[n - 40:n])) == 1: return None      # a scheme that pays its income out every day keeps one NAV: its return cannot be read from it
    ds, vs = ds[:n], vs[:n]; last, nav = ds[-1], vs[-1]; ann = layout in ANN; o = {}

    def on(d, tol=10):
        i = bisect.bisect_right(ds, d) - 1
        return i if i >= 0 and (d - ds[i]).days <= tol else None

    def short(key, d, days=None):
        i = on(d)
        if i is None or i == n - 1: return
        r = nav / vs[i] - 1
        o[key] = r * 100 * (365 / (days or (asof - d).days) if ann else 1)

    short("mtd", before(asof, 1)); short("m1", before(asof, 1))
    short("qtd", month_end(asof.year, (asof.month - 1) // 3 * 3)); short("ytd", dt.date(asof.year - 1, 12, 31))
    short("m3", before(asof, 3)); short("m6", before(asof, 6)); short("y1", before(asof, 12))
    o["d1"] = (nav / vs[-2] - 1) * 100 * (365 / (last - ds[-2]).days if ann else 1)
    for key, k in (("d3", 3), ("w1", 7), ("w2", 14)):
        i = on(last - dt.timedelta(days=k))
        if i is not None: o[key] = (nav / vs[i] - 1) * 100 * (365 / (last - ds[i]).days if ann else 1)
    for y in (2, 3, 5, 7, 10):
        i = on(before(asof, 12 * y))
        if i is not None: o["y%d" % y] = ((nav / vs[i]) ** (365 / (last - ds[i]).days) - 1) * 100
    d0, v0 = ds[0], vs[0]
    if launch and dt.date.fromisoformat(launch[0]) < d0: d0, v0 = dt.date.fromisoformat(launch[0]), launch[1]
    elif late or d0 < dt.date(2006, 6, 1): d0 = None          # the NAV history starts in April 2006, or was cut: the launch is not known
    if d0:
        yrs = (last - d0).days / 365
        if yrs >= 1: o["inc"] = ((nav / v0) ** (1 / yrs) - 1) * 100
        elif yrs > 0: o["inc"] = (nav / v0 - 1) * 100 / (yrs if ann else 1)
    for j in range(6):
        y = asof.year - 6 + j; a, b = on(dt.date(y - 1, 12, 31)), on(dt.date(y, 12, 31))
        if a is not None and b is not None and b > a: o["c%d" % j] = (vs[b] / vs[a] - 1) * 100
    for key, win, look, yrs in RR:
        if key not in RRUSE[layout]: continue
        s0 = shift(asof, 12 * look)
        if ds[0] > s0 + dt.timedelta(days=10): continue
        r = []
        for e in range(n - 1, 0, -1):
            t = ds[e] - dt.timedelta(days=win) if win > 0 else shift(ds[e], -win)
            if ds[e] < s0: break
            i = on(t)
            if i is None or i == e: continue
            q = vs[e] / vs[i]
            gap = (ds[e] - ds[i]).days          # days between the two NAVs: the start NAV is a few days older when the date falls on a holiday
            r.append((q ** (365 / gap) - 1) * 100 if yrs > 1 else (q - 1) * 100 * (365 / (gap if -4 < win else (ds[e] - t).days) if ann else 1))
        if len(r) >= 20: o[key + "x"], o[key + "n"], o[key + "a"] = max(r), min(r), sum(r) / len(r)
    firsts = []                                     # first NAV date of every month
    for i in range(n):
        if i == 0 or ds[i].month != ds[i - 1].month: firsts.append(i)
    if ds[0].day > 7: firsts = firsts[1:]
    for key, m in SIPS:
        if key != "si" and len(firsts) < m or key == "si" and late: continue
        L = firsts[-m:] if m else firsts
        if len(L) < 12: continue
        units = sum(1 / vs[i] for i in L)
        r = xirr([((ds[i] - ds[L[0]]).days, -1) for i in L] + [((last - ds[L[0]]).days, units * nav)])
        if r is not None: o[key] = r
    s0 = shift(asof, 36)                            # 1-month returns, one ending on every NAV date of the last 3 years
    if layout == "hy" and on(shift(s0, 1)) is not None:
        r = []
        for e in range(n - 1, 0, -1):
            if ds[e] < s0: break
            i = on(shift(ds[e], 1))
            if i is not None and i != e: r.append(vs[e] / vs[i] - 1)
        sd = statistics.pstdev(r); o["sd"] = sd * math.sqrt(12) * 100
        if sd > 1e-6: o["sh"] = (sum(r) / len(r) - RF / 1200) / sd
    return [last.isoformat(), nav, [round(o[k], 2) if o.get(k) is not None else None for k in KEYS]]


def place(k, name, code, ref):
    """[sheet id, group inside the sheet] of a fund, or None when the workbook has no sheet for it"""
    n = re.sub(r"\bbank of india\b", "", name.lower())          # a fund house, not a sector
    y = IMATURE.search(name); etf = bool(re.search(r"^Exchange Traded|^Other Scheme - .*ETF", k))
    if re.search(r"bharat bond", n): return ["bbf", ""] if re.search(r"fof|fund of fund", n) else ["tmf", y.group(1)] if y else None
    if etf and re.search(r"liquid|1d rate|overnight", n) and not re.search(r"midcap|smallcap|liquid 15", n): return ["liq", "Liquid ETFs"]
    if etf and re.search(r"g-?sec|gilt", n) and not y: return ["long", ""]
    if re.search(r"^(Index Funds|Exchange Traded|Other Scheme - .*(ETF|Index))", k):
        if y and re.search(r"sdl|g-?sec|gilt|bond|psu|crisil|aaa|ibx|nbfc|debt|target|maturity|financial serv", n): return ["tmf", y.group(1)]
        if k == "Index Funds - Debt Funds": return ["tmf", "Constant Duration Debt Index"]
    for sid, _, _, _, pat in SHEETS:
        if pat and re.search(pat, k): return [sid, "Balanced Hybrid" if sid == "baf" and "- Balanced Hybrid" in k else ""]
    if code in ref: return ref[code]
    if re.search(r"Gold ETF|Silver ETF", k) or (re.search(r"\b(gold|silver)\b", n) and re.search(r"FoF|Fund of Fund|ETF", k) and not re.search(r"world|mining|equity|multi|nifty", n)):
        return ["gold", ""]
    if re.search(r"Overseas|investing overseas", k, re.I):
        if re.search(r"treasury|bond|debt|income fund", n) and "equity" not in n: return ["odebt", ""]
        for g, pat in REGION:
            if re.search(pat, n): return ["intl", g]
        return ["intl", "Others"]
    if re.search(r"Fund of Fund|FoF", k):
        g = "Income Plus Arbitrage" if re.search(r"arbitrage", n) else "Multi Asset" if re.search(r"multi[- ]?asset|asset alloc", n) else \
            "Debt" if re.search(r"debt|bond|gilt|sdl|g-?sec|income|duration|liquid", n) else "Equity" if re.search(r"equity|nifty|sensex|bse|cap\b|momentum|value|quality|alpha|etf", n) else "Others"
        return ["dfof", g]
    if re.search(r"Sectoral|Thematic", k):
        for sid, pat in SECTOR:
            if re.search(pat, n): return [sid, ""]
        for g, pat in ABROAD:
            if re.search(pat, n): return ["intl", g]
    if k == "Index Funds - Equity Funds":
        for g, pat in ABROAD:
            if re.search(pat, n): return ["intl", g]
    return None


# ---- index total returns, worked out from the NAVs of the funds that copy the index ----
# An index fund earns the index's return, dividends included, less its expense ratio. Adding the expense ratio back day by day gives the total return index (TRI)
# to within about 0.1% a year (checked against the September 2026 workbook). The median of all funds on an index is taken, so one fund's tracking slip does not count.
NOTIDX = r"equal|momentum|quality|value|alpha|low[- ]vol|g-?sec|fof|fund of fund|plus|enhanced|shariah|ex[- ]bank|50:50|70:30"
INDEX = {      # key: (name shown, funds that copy it, words that rule a fund out)
    "N50": ("NIFTY 50 TRI", r"nifty ?50 (etf|index|plan)|etf nifty 50 bees|nifty ?50 bees", NOTIDX + "|elss|next|arbitrage|midcap|multicap"),
    "N100": ("NIFTY 100 TRI", r"nifty ?100 (etf|index)|etf nifty ?100$", NOTIDX),
    "M150": ("NIFTY Midcap 150 TRI", r"nifty ?midcap ?150 (etf|index)|etf nifty ?midcap ?150$", NOTIDX),
    "S250": ("NIFTY Smallcap 250 TRI", r"nifty ?small ?cap ?250 (etf|index)", NOTIDX),
    "N500": ("NIFTY 500 TRI", r"nifty ?500 (etf|index)", NOTIDX),
    "BANK": ("NIFTY Bank TRI", r"nifty bank (etf|index)|nifty bank bees", NOTIDX + "|psu|private"),
    "INFRA": ("NIFTY Infrastructure TRI", r"nifty infra(structure)? (etf|index)|etf nifty infra", NOTIDX),
    "PHARMA": ("NIFTY Pharma TRI", r"nifty pharma (etf|index)", NOTIDX),
    "IT": ("NIFTY IT TRI", r"nifty it (etf|index)|etf nifty it$", NOTIDX),
    "CONS": ("NIFTY India Consumption TRI", r"nifty india consumption( etf| index|$)", NOTIDX + "|new age"),
    "MNC": ("NIFTY MNC TRI", r"nifty mnc (etf|index)", NOTIDX),
    "MFG": ("NIFTY India Manufacturing TRI", r"nifty india manufacturing (etf|index)", NOTIDX),
    "GS10": ("NIFTY 10 yr Benchmark G-Sec", r"nifty 10 ?yr benchmark g-?sec", r"fof|fund of fund|plus"),
    "GS813": ("NIFTY 8-13 yr G-Sec", r"nifty 8-13 yr g-?sec", r"fof|fund of fund|plus"),
    "ON": ("NIFTY 1D Rate (overnight)", r"nifty 1d rate liquid", r"fof|fund of fund"),
    "GOLD": ("Gold price in India", r"\bgold\b.*\betf|\betf gold|gold (bees|exchange)", r"fof|fund of fund|silver|mining|world|passive"),
    "SILVER": ("Silver price in India", r"\bsilver\b.*\betf|\betf silver|silver (bees|exchange)", r"fof|fund of fund|gold|passive"),
}
# indices that are a fixed mix of others, set back to these weights every quarter: that is how NSE defines them
MIX = {"LM250": ("NIFTY LargeMidcap 250 TRI", {"N100": .5, "M150": .5}), "MC": ("NIFTY500 Multicap 50:25:25 TRI", {"N100": .5, "M150": .25, "S250": .25})}
PRICE = {"N500": "NIFTY500", "S250": "NIFTYSML250"}          # price index files that carry a TRI further back, with the dividend yield seen while both exist
USE = {"large": ["N100"], "mid": ["M150"], "lm": ["LM250"], "small": ["S250"], "flexi": ["N500"], "multi": ["MC"], "elss": ["N500"], "focused": ["N500"], "value": ["N500"], "divy": ["N500"], "contra": ["N500"],
       "bank": ["BANK"], "infra": ["INFRA"], "pharma": ["PHARMA"], "tech": ["IT"], "cons": ["CONS"], "mnc": ["MNC"], "mfg": ["MFG"], "agg": ["N500"], "baf": ["N50"], "esf": ["N50"], "maaf": ["N50"], "chf": ["N50"],
       "on": ["ON"], "liq": ["ON"], "gilt": ["GS10"], "gilt10": ["GS10"], "long": ["GS813"], "gold": ["GOLD", "SILVER"]}


def rebuild(funds):
    """funds: [(points, expense ratio % a year)] -> [(date, level)]: each day's median growth of the funds, with their cost added back"""
    F = []
    for pts, ter in funds:
        pts = [q for q in (pts[20:] if len(pts) > 90 else pts) if q[1] > 0]        # the first weeks of a new fund are partly in cash
        if len(pts) > 1: F.append((dict(pts), math.log(1 + ter / 100) / 365, pts[0][0], pts[-1][0]))
    if not F: return []
    have = {}
    for m, *_ in F:
        for d in m: have[d] = have.get(d, 0) + 1
    out = []
    for d in sorted(have):
        if have[d] * 2 < sum(1 for _, _, a, b in F if a <= d <= b): continue       # a date only a few funds report, such as a weekend
        if not out: out = [(d, 100.0)]; continue
        d0, v0 = out[-1]; g = (d - d0).days
        L = [math.log(m[d] / m[d0]) + c * g for m, c, *_ in F if d in m and d0 in m]
        if L: out.append((d, v0 * math.exp(statistics.median(L))))
        elif g > 40: out = [(d, 100.0)]          # no fund links the two dates: start again rather than guess
    return out


def growing(pts):
    """pts from the day a liquid ETF stopped paying its income out: while it did, its NAV stood still and showed no return"""
    k = max((i for i in range(10, len(pts)) if pts[i][1] == pts[i - 10][1]), default=None)
    return pts if k is None else pts[k:]


def mixed(parts):
    """parts: [(weight, points)], weights restored at the end of every March, June, September and December"""
    maps = [dict(p) for _, p in parts]; days = sorted(set.intersection(*(set(m) for m in maps))); out = []; lvl = 100.0; base = None
    for i, d in enumerate(days):
        if base is None: base = d; b0 = lvl
        lvl = b0 * sum(w * m[d] / m[base] for (w, _), m in zip(parts, maps)); out.append((d, lvl))
        if i + 1 < len(days) and d.month in (3, 6, 9, 12) and days[i + 1].month != d.month: base = d; b0 = lvl
    return out


def longer(tri, name):
    """years older than 5: the price index plus the dividend yield measured over the last 5 years"""
    import csv
    P = []
    for q in csv.DictReader(open(f"data/prices/{name}.csv")):
        try: P.append((dt.date.fromisoformat(q["Date"][:10]), float(q["Close"])))
        except Exception: pass
    P.sort(); m = dict(P); both = [(d, v, m[d]) for d, v in tri if d in m]
    if len(both) < 24: return tri, None
    (b, tb, pb) = both[-1]; a, ta, pa = next(q for q in both if q[0] >= shift(b, 60))      # join 5 years back: before that only one or two funds copied these indices, and they lagged
    y = math.log((tb / ta) / (pb / pa)) / ((b - a).days / 365)
    if not 0.003 < y < 0.03: return tri, None
    return [(d, ta * p / pa * math.exp(-y * (a - d).days / 365)) for d, p in P if d < a] + [q for q in tri if q[0] >= a], y


OFFICIAL = {"N500": "NIFTY500_TRI", "N50": "NIFTY50_TRI", "M150": "NIFTYMID150_TRI_est", "S250": "NIFTYSML250_TRI_est", "N100": "NIFTY100_TRI_est"}      # TRI history files in data/index_long, used in place of the worked-out index up to their last date
# _est: no TRI file is at hand, so it is the price index plus the Nifty 500's dividend yield of each day, times 0.72 for Midcap 150, 0.75 for Smallcap 250 and 1.09 for Nifty 100
# (their 10-year average yield against the Nifty 500's). Within 0.2% a year of the September 2026 workbook on every period
EST = {k for k, f in OFFICIAL.items() if f.endswith("_est")}


# sector indices: the last 5 years come from index funds, older years from the same kind of estimate (its dividend level is measured on the funds)
OLDER = {"IT": "NIFTYIT_TRI_est", "PHARMA": "NIFTYPHARMA_TRI_est", "MNC": "NIFTYMNC_TRI_est", "INFRA": "NIFTYINFRA_TRI_est", "CONS": "NIFTYCONSUMPTION_TRI_est", "BANK": "BANKNIFTY_TRI_est"}


def older(key, pts):
    import csv
    E = sorted((dt.date.fromisoformat(q["Date"][:10]), float(q["Close"])) for q in csv.DictReader(open(f"data/index_long/{OLDER[key]}.csv"))); m = dict(E)
    a, v = next(q for q in pts if q[0] in m and q[0] >= shift(pts[-1][0], 60))
    return [(d, v * x / m[a]) for d, x in E if d < a] + [q for q in pts if q[0] >= a]


def official(key, pts):
    """TRI history file, carried on after its last date by the growth of the worked-out index -> (points, last date in the file)"""
    import csv
    F = sorted((dt.date.fromisoformat(q["Date"][:10]), float(q["Close"])) for q in csv.DictReader(open(f"data/index_long/{OFFICIAL[key]}.csv")))
    if len(F) < 250: return pts, None
    d0, v0 = F[-1]; b = [v for d, v in pts if d <= d0]
    return F + ([(d, v0 * v / b[-1]) for d, v in pts if d > d0] if b else []), d0


def isx(k):
    """an exchange traded fund: it has one plan only, which AMFI marks direct for some fund houses"""
    return bool(re.search(r"^Exchange Traded|^Other Scheme - .*ETF", k))


class Comps:
    def __init__(self, out, log, months=3):
        self.out = out + "/comps"; self.root = out; self.log = log; os.makedirs(self.out, exist_ok=True)
        self.ref = {}; self.launch = {}
        try:
            j = json.load(open(out + "/comps_ref.json")); self.ref = j.get("place", {}); self.launch = j.get("launch", {})
        except Exception: log.append("comps: comps_ref.json not found, sector and FoF sheets use names only")
        t = dt.datetime.now(dt.timezone.utc).date() - dt.timedelta(days=1)       # the last day of a month counts from the 2nd of the next one
        a = month_end(t.year, t.month - 1); redo = os.environ.get("COMPS_REDO") == "1"
        self.dates = [d for i, d in enumerate(before(a, i) for i in range(months)) if i == 0 or redo or self.old(d)]
        self.lay = {s[0]: s[3] for s in SHEETS}; self.got = {d: {} for d in self.dates}; self.idx = {}; self.bad = 0; self.last = {}
        try: self.ter = {self.nk(k): v for k, v in (json.load(open(out + "/extra.json")).get("ter") or {}).items()}
        except Exception: self.ter = {}

    def cost(self, code):
        """expense ratio from the fund's saved page when AMFI's list does not have it"""
        try: return float(json.load(open(f"{self.root}/g/{code}.json"))["m"]["expense_ratio"])
        except Exception: return None

    @staticmethod
    def nk(t): return re.sub(r"[^a-z0-9]", "", re.sub(r"\([^()]*segregated[^()]*\)", "", t or "", flags=re.I).lower())

    def old(self, d):
        try: return json.load(open(f"{self.out}/{d:%Y-%m}.json")).get("ver", 1) < VER
        except Exception: return True

    def add(self, x, pts):
        """x: scheme from AMFI's file with c, n, k, p, pk. Regular plans (and schemes whose plan AMFI leaves blank) are measured."""
        try:
            if (x["p"] == "D" or isx(x["k"])) and re.search(r"nifty|gold|silver", x["n"], re.I):
                t = self.ter.get(self.nk(x["n"])) or {}; ter = t.get("D") or t.get("R")
                if not ter: ter = self.cost(x["c"])
                for key, (_, yes, no) in INDEX.items():
                    if re.search(yes, x["n"].strip(), re.I) and not re.search(no, x["n"], re.I) and not (len(pts) > 40 and len({v for _, v in pts[-40:]}) == 1):
                        self.idx.setdefault(key, {})[x["c"]] = (x["n"], pts, ter)
            if x["p"] == "D" and x.get("pk") and not isx(x["k"]): return
            w = place(x["k"], x["n"], x["c"], self.ref)
            if not w or w[0] not in self.lay: return
            for d in self.dates:
                m = measure(pts, d, self.lay[w[0]], self.launch.get(x["c"]), x.get("late"))
                if m: self.got[d][x["c"]] = [x["n"], w[0], w[1]] + m
        except Exception as e:
            self.bad += 1
            if self.bad < 6: self.log.append(f"comps {x.get('c')}: {e!r}"[:160])

    def facts(self, index):
        """size, cost, managers and holdings as they are now, for the latest month only"""
        nk = lambda s: re.sub(r"[^a-z0-9]", "", re.sub(r"\([^()]*segregated[^()]*\)", "", s or "", flags=re.I).lower())
        try: X = json.load(open(self.root + "/extra.json"))
        except Exception: X = {}
        T = {nk(k): v for k, v in (X.get("ter") or {}).items()}; A = X.get("aumc") or {}
        direct = {(r["a"], nk(r["n"])): r["c"] for r in index if r["p"] == "D" and not r.get("x")}; F = {}
        for r in index:
            f = {}
            if r["c"] in A: f["au"] = round(A[r["c"]])
            if T.get(nk(r["n"]), {}).get("R") is not None: f["te"] = T[nk(r["n"])]["R"]
            L = self.launch.get(r["c"]); f["la"] = L[0] if L else (r["inc"] if r["inc"] > "2006-06" else None)
            try:
                g = json.load(open(f"{self.root}/g/{direct[(r['a'], nk(r['n']))]}.json")); H = [h for h in g.get("hold") or [] if h.get("corpus_per")]
                f["lo"] = (g["m"].get("exit_load") or "")[:160]; f["fm"] = ", ".join(dict.fromkeys(m["person_name"].strip() for m in g.get("mgr") or [] if m.get("person_name")))[:120]
                if H:
                    f["pd"] = (dt.datetime.fromisoformat(H[0]["portfolio_date"][:19]) + dt.timedelta(hours=5.5)).date().isoformat()
                    eq = [h for h in H if h.get("nature_name") == "EQUITY"]; s = {}
                    f["eq"] = round(sum(h["corpus_per"] for h in eq), 1); f["de"] = round(sum(h["corpus_per"] for h in H if h.get("nature_name") == "DEBT"), 1)
                    f["ns"] = len(eq); f["t10"] = round(sum(sorted((h["corpus_per"] for h in H if h.get("nature_name") != "CASH"), reverse=True)[:10]), 1)
                    for h in eq: s[h.get("sector_name") or "Other"] = s.get(h.get("sector_name") or "Other", 0) + h["corpus_per"]
                    f["se"] = ", ".join(f"{a} ({b:.1f})" for a, b in sorted(s.items(), key=lambda q: -q[1])[:5])
            except Exception: pass
            F[r["c"]] = {k: v for k, v in f.items() if v not in (None, "")}
        return F

    def indices(self, index):
        """{key: (name, points, funds used)}"""
        hide = {q["c"] for q in index if q.get("x")}; out = {}
        for key, F in self.idx.items():
            L = [(p, ter) for c, (n, p, ter) in F.items() if c not in hide and ter and 0 < ter < 1.5]
            nm = INDEX[key][0]
            if not L: L = [(p, 0) for c, (n, p, ter) in F.items() if c not in hide]; nm = nm.replace(" TRI", "") + " (index funds, after cost)"       # no expense ratio known: shown as it is and named so
            if key == "ON": L = [(p, t) for p, t in ((growing(p), t) for p, t in L) if len(p) > 40]
            pts = rebuild(L); y = None
            if key in PRICE and pts:
                try: pts, y = longer(pts, PRICE[key])
                except Exception as e: self.log.append(f"comps index {key}, price file: {e!r}"[:160])
            if key in OLDER and pts:
                try: pts = older(key, pts); self.log.append(f"comps index {nm}: years older than 5 from the price index plus estimated dividends")
                except Exception as e: self.log.append(f"comps index {key}, older years: {e!r}"[:160])
            if key in OFFICIAL:
                try:
                    pts, end = official(key, pts)
                    if end: self.last[key] = end; nm = INDEX[key][0]; y = None; self.log.append(f"comps index {nm}: TRI history file up to {end}, index funds after that")
                except Exception as e: self.log.append(f"comps index {key}, TRI file: {e!r}"[:160])
            if len(pts) > 40: out[key] = (nm, pts, len(L)); self.log.append(f"comps index {nm}: from {len(L)} funds, since {pts[0][0]}" + (f", dividend yield {y * 100:.2f}% used for years older than 5" if y else ""))
        for key, (nm, W) in MIX.items():
            if all(k in out for k in W): out[key] = (nm, mixed([(w, out[k][1]) for k, w in W.items()]), min(out[k][2] for k in W))
        return out

    def save(self, index):
        try: IX = self.indices(index)
        except Exception as e: IX = {}; self.log.append(f"comps indices failed: {e!r}"[:300])
        good = {r["c"]: r for r in index if (r["p"] == "R" or isx(r["k"])) and not r.get("x")}
        for d in self.dates:
            rows = [[c] + v for c, v in self.got[d].items() if c in good]
            if len(rows) < 300 and len(index) > 1000: self.log.append(f"comps {d:%b %Y}: only {len(rows)} funds, not saved"); continue
            bms = {}
            for s in SHEETS:
                L = [[IX[k][0]] + m + ["m" if k in MIX else "e" if k in EST and k in self.last else IX[k][2] if k not in self.last else 0 if d <= self.last[k] else -IX[k][2]] for k in USE.get(s[0], []) if k in IX for m in [measure(IX[k][1], d, s[3], None, True)] if m]
                if L: bms[s[0]] = L
            o = {"ver": VER, "asof": d.isoformat(), "at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M"), "keys": KEYS, "sheets": [[s[0], s[1], s[2], s[3]] for s in SHEETS], "rows": rows, "bm": bms}
            if d == max(self.dates):
                F = self.facts([good[r[0]] for r in rows] + [r for r in index if r["p"] == "D"]); o["facts"] = {r[0]: F[r[0]] for r in rows if F.get(r[0])}
            json.dump(o, open(f"{self.out}/{d:%Y-%m}.json", "w"), separators=(",", ":"), ensure_ascii=False)
            cnt = {}
            for r in rows: cnt[r[2]] = cnt.get(r[2], 0) + 1
            self.log.append(f"comps {d:%b %Y}: {len(rows)} regular growth plans in {len(cnt)} sheets, {len(bms)} sheets with an index; empty sheets: {', '.join(s[1] for s in SHEETS if s[0] not in cnt) or 'none'}")
        L = sorted((f[:-5] for f in os.listdir(self.out) if re.match(r"\d{4}-\d\d\.json$", f)), reverse=True)
        json.dump(L, open(self.out + "/list.json", "w"))
