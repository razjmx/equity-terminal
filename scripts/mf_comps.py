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
data/mf/comps_ref.json (optional) holds the sheet of the sector, overseas and fund-of-funds schemes, and launch dates older than the NAV history (April 2006)."""
import bisect, datetime as dt, json, math, os, re, statistics

EPOCH = dt.date(2000, 1, 1)
DEBT = "Debt"; EQ = "Equity"; HY = "Hybrid"; OT = "Overseas, FoF and others"
# id, tab name, family, layout, category regex (on the joined category name), TRI benchmark
SHEETS = [
    ("large", "Large Cap", EQ, "eq", r"^Equity Scheme - Large Cap", "NIFTY 100"),
    ("mid", "Mid Cap", EQ, "eq", r"^Equity Scheme - Mid Cap", "NIFTY MIDCAP 150"),
    ("lm", "Large & Mid", EQ, "eq", r"^Equity Scheme - Large & Mid", "NIFTY LARGEMIDCAP 250"),
    ("small", "Small Cap", EQ, "eq", r"^Equity Scheme - Small Cap", "NIFTY SMALLCAP 250"),
    ("flexi", "Flexi Cap", EQ, "eq", r"^Equity Scheme - Flexi", "NIFTY 500"),
    ("multi", "Multi Cap", EQ, "eq", r"^Equity Scheme - Multi Cap", "NIFTY500 MULTICAP 50:25:25"),
    ("elss", "ELSS", EQ, "eq", r"^Equity Scheme - ELSS", "NIFTY 500"),
    ("focused", "Focused", EQ, "eq", r"^Equity Scheme - Focused", "NIFTY 500"),
    ("bank", "Bank & Financial Services", EQ, "eq", None, "ETF:ICICI Prudential Nifty Bank ETF|Nifty Bank ETF"),
    ("infra", "Infrastructure", EQ, "eq", None, "ETF:ICICI Prudential Nifty Infra(structure)? ETF|Nifty Infra(structure)? ETF"),
    ("pharma", "Pharma & Healthcare", EQ, "eq", None, "ETF:Nippon India (ETF )?Nifty Pharma|Nifty Pharma ETF"),
    ("tech", "Technology", EQ, "eq", None, "ETF:Nippon India (ETF )?Nifty IT|Nifty IT ETF"),
    ("cons", "Consumption", EQ, "eq", None, "ETF:Nippon India (ETF )?Nifty India Consumption|Nifty India Consumption ETF"),
    ("mnc", "MNC", EQ, "eq", None, "ETF:Nifty MNC ETF"),
    ("mfg", "Manufacturing", EQ, "eq", None, "ETF:Mirae Asset Nifty India Manufacturing ETF|Nifty India Manufacturing ETF"),
    ("value", "Value", EQ, "eq", r"^Equity Scheme - Value", "NIFTY 500"),
    ("divy", "Dividend Yield", EQ, "eq", r"^Equity Scheme - Dividend", "NIFTY 500"),
    ("contra", "Contra", EQ, "eq", r"^Equity Scheme - Contra", "NIFTY 500"),
    ("agg", "Aggressive Hybrid", HY, "eqd", r"^Hybrid Scheme - Aggressive", "NIFTY 500"),
    ("baf", "Balanced", HY, "hy", r"^Hybrid Scheme - (Dynamic|Balanced)", None),
    ("esf", "Equity Savings", HY, "hy", r"^Hybrid Scheme - Equity Sav", None),
    ("arb", "Arbitrage", HY, "arb", r"^Hybrid Scheme - Arbitrage", "NIFTY 50 ARBITRAGE"),
    ("maaf", "Multi Asset", HY, "hy", r"^Hybrid Scheme - Multi Asset", None),
    ("chf", "Conservative Hybrid", HY, "hy", r"^Hybrid Scheme - Conservative", None),
    ("on", "Overnight", DEBT, "on", r"Overnight", None),
    ("liq", "Liquid", DEBT, "liq", r"^Debt Scheme - Liquid|^Income.* - Liquid", None),
    ("usd", "Ultra Short", DEBT, "liq", r"Ultra Short (Duration|Term)|Ultra Short$", None),
    ("mm", "Money Market", DEBT, "mm", r"Money Market", None),
    ("low", "Low Duration", DEBT, "mm", r"Low Duration|Ultra Short to Short", None),
    ("short", "Short Duration", DEBT, "debt", r"- Short (Duration|Term)", None),
    ("bpsu", "Banking & PSU", DEBT, "debt", r"Banking and PSU", None),
    ("corp", "Corporate Bond", DEBT, "debt", r"Corporate Bond", None),
    ("gilt", "Gilt", DEBT, "debt", r"- Gilt Fund$", None),
    ("dyn", "Dynamic Bond", DEBT, "debt", r"^(Debt|Income).* - Dynamic", None),
    ("med", "Medium Duration", DEBT, "debt", r"- Medium (Duration|Term)", None),
    ("medl", "Medium to Long", DEBT, "debt", r"- Medium to Long", None),
    ("long", "Long Duration", DEBT, "debt", r"- Long (Duration|Term)", None),
    ("gilt10", "Gilt 10 Year", DEBT, "debt", r"10[- ]year", None),
    ("credit", "Credit Risk", DEBT, "debt", r"Credit Risk", None),
    ("float", "Floater", DEBT, "debt", r"Float", None),
    ("tmf", "Target Maturity", DEBT, "tmf", None, None),
    ("intl", "International", OT, "fof", None, None),
    ("gold", "Gold & Silver", OT, "fof", None, None),
    ("dfof", "Domestic FoF", OT, "fof", None, None),
    ("bbf", "Bharat Bond FoF", OT, "tmf", None, None),
    ("odebt", "Overseas Debt", OT, "debt", None, None),
    ("child", "Children's", OT, "fof", r"Child", None),
    ("ret", "Retirement", OT, "fof", r"Retirement", None),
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
VER = 2          # raise it when a formula or a sheet changes: saved months of an older version are then rebuilt while their NAVs are at hand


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
    for sid, _, _, _, pat, _ in SHEETS:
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


def fetch_tri(names, start, log):
    """total return index values from niftyindices.com: {name: [(date, value)]}. Whatever fails is left out."""
    import requests
    out = {}; s = requests.Session()
    s.headers.update({"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "Accept": "application/json, text/javascript, */*; q=0.01",
                      "Content-Type": "application/json; charset=UTF-8", "X-Requested-With": "XMLHttpRequest", "Origin": "https://www.niftyindices.com", "Referer": "https://www.niftyindices.com/reports/historical-data"})
    try: s.get("https://www.niftyindices.com/reports/historical-data", timeout=30)
    except Exception as e: log.append(f"comps, TRI: niftyindices.com did not open: {e!r}"[:200]); return out
    today = dt.date.today(); raw = ""
    for nm in sorted(names):
        P = {}; err = ""
        for y in range(start, today.year + 1):
            a, b = dt.date(y, 1, 1), min(dt.date(y, 12, 31), today)
            info = "{'name':'%s','startDate':'%s','endDate':'%s','indexName':'%s'}" % (nm, a.strftime("%d-%b-%Y"), b.strftime("%d-%b-%Y"), nm)
            try:
                r = s.post("https://www.niftyindices.com/Backpage.aspx/getTotalReturnIndexString", data=json.dumps({"cinfo": info}), timeout=40); raw = r.text
                for q in json.loads(r.json()["d"]):
                    P[dt.datetime.strptime(q["Date"].strip(), "%d %b %Y").date()] = float(str(q["TotalReturnsIndex"]).replace(",", ""))
            except Exception as e:
                err = f"HTTP {getattr(r, 'status_code', '?') if raw else '?'}, {e!r}"[:120]
                if y > start and not P: break
        ok = len(P) > 200 and (today - max(P)).days < 15
        if ok: out[nm] = sorted(P.items())
        else:
            log.append(f"comps, TRI {nm}: {len(P)} days, not used, the ETF is the benchmark. {err}; answer starts {raw[:160]!r}")
            if not out: break             # the site is not answering with data: no point in asking for the other indices
    return out


PROXY = {"NIFTY 100": r"nifty 100 (etf|index)|etf nifty 100$", "NIFTY MIDCAP 150": r"nifty ?midcap 150 (etf|index)|etf nifty ?midcap 150$", "NIFTY LARGEMIDCAP 250": r"large ?midcap 250 (etf|index)", "NIFTY SMALLCAP 250": r"nifty ?small ?cap 250 (etf|index)",
         "NIFTY 500": r"nifty 500 (etf|index)", "NIFTY500 MULTICAP 50:25:25": r"multicap 50:25:25 (etf|index)", "NIFTY 50 ARBITRAGE": r"$^"}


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
        self.lay = {s[0]: s[3] for s in SHEETS}; self.got = {d: {} for d in self.dates}; self.bm = {}; self.bad = 0
        self.need = sorted({s[5] for s in SHEETS if s[5]})

    def old(self, d):
        try: return json.load(open(f"{self.out}/{d:%Y-%m}.json")).get("ver", 1) < VER
        except Exception: return True

    def add(self, x, pts):
        """x: scheme from AMFI's file with c, n, k, p, pk. Regular plans (and schemes whose plan AMFI leaves blank) are measured."""
        try:
            etf = [b for b in self.need if (re.search(b[4:], x["n"], re.I) if b.startswith("ETF:") else re.search(PROXY[b], x["n"].strip(), re.I) and not re.search(r"equal|momentum|quality|value|low vol", x["n"], re.I))]
            if etf:
                for b in etf:
                    old = self.bm.get(b); isetf = lambda n: bool(re.search(r"\betf\b", n, re.I)); a = (b.startswith("ETF:") and bool(re.search(b[4:].split("|")[0], x["n"], re.I)), isetf(x["n"]), -pts[0][0].toordinal())    # the workbook's own ETF first, then the longest history
                    if not old or a > old[0]: self.bm[b] = (a, x["n"], pts)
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

    def save(self, index):
        good = {r["c"]: r for r in index if (r["p"] == "R" or isx(r["k"])) and not r.get("x")}
        tri = fetch_tri([b for b in self.need if not b.startswith("ETF:")], self.dates[-1].year - 11, self.log)
        for d in self.dates:
            rows = [[c] + v for c, v in self.got[d].items() if c in good]
            if len(rows) < 300 and len(index) > 1000: self.log.append(f"comps {d:%b %Y}: only {len(rows)} funds, not saved"); continue
            bms = {}
            for s in SHEETS:
                b = s[5]
                if not b: continue
                pts, nm = (tri[b], b.title().replace("Nifty", "NIFTY") + " - TRI") if b in tri else (self.bm[b][2], self.bm[b][1]) if b in self.bm else (None, None)
                m = measure(pts, d, s[3]) if pts else None
                if m: bms[s[0]] = [nm] + m
            o = {"ver": VER, "asof": d.isoformat(), "at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M"), "keys": KEYS, "sheets": [[s[0], s[1], s[2], s[3]] for s in SHEETS], "rows": rows, "bm": bms}
            if d == max(self.dates):
                F = self.facts([good[r[0]] for r in rows] + [r for r in index if r["p"] == "D"]); o["facts"] = {r[0]: F[r[0]] for r in rows if F.get(r[0])}
            json.dump(o, open(f"{self.out}/{d:%Y-%m}.json", "w"), separators=(",", ":"), ensure_ascii=False)
            cnt = {}
            for r in rows: cnt[r[2]] = cnt.get(r[2], 0) + 1
            self.log.append(f"comps {d:%b %Y}: {len(rows)} regular growth plans in {len(cnt)} sheets, {len(bms)} benchmarks; empty sheets: {', '.join(s[1] for s in SHEETS if s[0] not in cnt) or 'none'}")
        L = sorted((f[:-5] for f in os.listdir(self.out) if re.match(r"\d{4}-\d\d\.json$", f)), reverse=True)
        json.dump(L, open(self.out + "/list.json", "w"))
