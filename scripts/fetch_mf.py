"""Mutual fund NAVs for every open-ended growth scheme in India.
Sources: AMFI NAVAll.txt (every scheme's latest NAV, category and fund house) and mfapi.in (full NAV history per scheme, free, built on AMFI data).
Writes: data/mf/index.json            one compact row per scheme (name, fund house, category, plan, NAV, returns, risk) for search, lists and ranking
        data/mf/comps/<month>.json month-end comparison tables for the Monthly Comps page (full run only, see mf_comps.py)
        data/mf/nav/<quarter>_<digit>.json  every daily NAV of the last 10 years (full run only, see mf_navs.py)
        data/mf/c_<n>.json            NAV history for every scheme of one category, thinned for charts: daily for the last 100 days, weekly up to 2 years,
                                      monthly up to 10 years (dates as days since 2000-01-01). Returns are always computed from the full history, not the thinned one.
MODE=full   (default) download every scheme's history from mfapi.in (slow, run weekly); recomputes everything
MODE=daily  fast: reads AMFI's latest NAV and refreshes the NAV and EVERY return in index.json. The start NAVs of the 6-month to 10-year returns come from
            bz.json, which the full run writes for the next WINDOW days (the saved chart history is too thin to look them up). Volatility, drawdown
            and the risk ratios refresh with the full run.
Returns run between calendar dates (22 Dec 2025 to 22 Dec 2026), from the NAV on the start date or the last one before it. Over 1 year they are
annualised on the exact number of days. Env: LIMIT=N for a test run."""
import json, math, os, re, time, csv, bisect, statistics, datetime as dt
from concurrent.futures import ThreadPoolExecutor
import requests

MODE = os.environ.get("MODE", "full")
LIMIT = int(os.environ.get("LIMIT", "0") or 0)
OUT = "data/mf"; os.makedirs(OUT, exist_ok=True)
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"}
NOW = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M")
LOG = []
BAD = re.compile(r"IDCW|INCOME DISTRIBUTION|DIVIDEND|PAYOUT|REINVEST|BONUS|SEGREGATED|UNCLAIMED|FIXED MATURITY|FMP|INTERVAL|CAPITAL PROTECTION", re.I)
# Words in a FUND's name that look like something to skip but are not: "Dividend Yield" is a fund category, and AMFI adds a note such as
# "(Existing Number of Segregated Portfolios - 2)" or "(scheme has Two segregated portfolios)" to the name of the main fund.
# A real side-pocket ("... Segregated Portfolio 1") carries no such note and is still skipped.
NOTE = re.compile(r"\s*\((?:[^()]*\b(?:number of|has|with|have|having)\b[^()]*\bsegregated\b[^()]*)\)|\s*-?\s*\b(?:existing )?number of segregated portfolios?\s*[-:]?\s*\d+", re.I)
YIELD = re.compile(r"dividend\s+yield", re.I)


def plain(t): return YIELD.sub("DivYield", NOTE.sub("", t))


SAMPLES = []


def parse_amfi():
    r = requests.get("https://www.amfiindia.com/spages/NAVAll.txt", headers=UA, timeout=90)
    r.raise_for_status()
    text = r.content.decode("utf-8", "replace")
    lines = text.replace("\r", "").split("\n")
    LOG.append(f"AMFI file: {len(r.content)} bytes, {len(lines)} lines; first lines: {[x[:70] for x in lines[:3]]}")
    cat = amc = ""
    rows = []
    bad = {"short": 0, "nav": 0, "date": 0}
    for line in lines:
        line = line.strip()
        if not line or line.startswith("Scheme Code"):
            continue
        if ";" not in line:
            if re.search(r"Schemes?\s*\(", line):
                cat = line
            else:
                amc = line
            continue
        p = [x.strip() for x in line.split(";")]
        if len(p) < 5 or not p[0].isdigit():
            bad["short"] += 1; continue
        try: nav = float(p[-2])
        except Exception: bad["nav"] += 1; continue
        d = None
        for f in ("%d-%b-%Y", "%d-%m-%Y", "%Y-%m-%d", "%d-%b-%y"):
            try: d = dt.datetime.strptime(p[-1], f).strftime("%Y-%m-%d"); break
            except Exception: pass
        if not d: bad["date"] += 1; continue
        mid = p[1:-2]
        isins = [x for x in mid if re.match(r"IN[A-Z0-9]{10}$", x)]
        names = [x for x in mid if x and x not in isins and x != "-"]
        # AMFI can put plan and option in separate columns, so keep every text field: the name is the first field that is not a plan/option word
        opt = re.compile(r"^(direct|regular|growth|idcw|income distribution|bonus|plan|option|payout|reinvest)", re.I)
        core = [x for x in names if not opt.match(x)]
        if len(SAMPLES) < 10 and (len(rows) % 1500 == 0): SAMPLES.append(line[:230])
        rows.append({"c": p[0], "n": (core[0] if core else max(names, key=len)) if names else "", "f": " | ".join(names), "isin": isins[0] if isins else "", "a": amc, "cat": cat, "nav": nav, "d": d})
    LOG.append("AMFI raw sample lines: " + " || ".join(SAMPLES))
    LOG.append(f"AMFI parsed: {len(rows)} schemes; rejected {bad}; newest date {max((x['d'] for x in rows), default='none')}; sample category: {rows[0]['cat'] if rows else ''!r}")
    return rows


# SEBI renamed the fund categories in February 2026 and AMFI's file carries old and new names side by side ("Equity Scheme - Small Cap Fund" and
# "Equity Schemes - Small Cap Fund"). One name per category, otherwise the funds of one category are split over two lists and two rankings.
KIND = [(r"^equity schemes?$", "Equity Scheme"), (r"^hybrid schemes?$", "Hybrid Scheme"), (r"^(debt schemes?|income/debt oriented schemes?)$", "Debt Scheme"),
        (r"^solution oriented schemes?\W*$", "Solution Oriented Scheme")]
TAIL = [(r"ultra short to short|low duration", "Ultra Short to Short Term Fund"), (r"^ultra short", "Ultra Short Term Fund"), (r"^short (duration|term)", "Short Term Fund"),
        (r"^medium to long", "Medium to Long Term Fund"), (r"^medium (duration|term)", "Medium Term Fund"), (r"^long (duration|term)", "Long Term Fund"),
        (r"^dynamic (bond|term)", "Dynamic Term Fund"), (r"^banking and psu", "Banking and PSU Debt Fund"), (r"^float", "Floating Interest Rates Fund"),
        (r"10.?year constant|constant (maturity|duration)", "10-year Constant Maturity Gilt Fund"),
        (r"^elss", "ELSS Tax Saver Fund"), (r"balanced advantage|dynamic asset", "Balanced Advantage Fund/ Dynamic Asset Allocation"),
        (r"^equity savings", "Equity Savings Fund"), (r"^multi asset", "Multi Asset Allocation Fund")]
DEBTIX = re.compile(r"SDL|G-?\s?SEC|GILT|BOND|IBX|\bAAA\b|T-?BILL|DEBT|LIQUID|1D RATE|MATURITY", re.I)
MIXIX = re.compile(r"(MIDCAP|SMALLCAP|MOMENTUM|NIFTY ?50|NIFTY ?500).* PLUS .*G-?\s?SEC", re.I)


def canon(k, name):
    head, _, tail = k.partition(" - "); head, tail = head.strip(), tail.strip()
    if re.search(r"child", k, re.I): return "Solution Oriented Scheme - Children\u2019s Fund"
    if re.search(r"fund of funds?|\bfof\b", k, re.I): return "Other Scheme - FoF " + ("Overseas" if re.search(r"overseas", k, re.I) else "Domestic")
    if k == "Other Scheme - Index Funds":       # the old name does not say equity or debt: the index name does
        return "Index Funds - " + ("Hybrid Fund" if MIXIX.search(name) else "Debt Funds" if DEBTIX.search(name) else "Equity Funds")
    if re.search(r"\betfs?\b", k, re.I) and head == "Other Scheme":
        t = "Gold" if re.search(r"gold", k, re.I) else "Silver" if re.search(r"silver", name, re.I) else "Debt" if DEBTIX.search(name) else "Equity"
        return f"Exchange Traded Funds (ETFs) - {t} ETF"
    for pat, new in KIND:
        if re.search(pat, head, re.I):
            if new == "Equity Scheme" and re.match(r"sectoral|thematic", tail, re.I): return "Equity Scheme - Sectoral/ Thematic"
            for q, t in TAIL:
                if re.search(q, tail, re.I): tail = t; break
            return new + " - " + tail
    return k


# AMFI's file files this code (NAV about 61, the regular growth plan of Bandhan Short Term Fund) under the name and category of Medium to Long Term Fund
WRONG_NAME = {"108768": ("Medium to Long", "Bandhan Short Term Fund", "Debt Scheme - Short Term Fund")}


def select(rows):
    today = dt.date.today()
    out = []
    for x in rows:
        w = WRONG_NAME.get(x["c"])
        if w and w[0].lower() in x["n"].lower():
            x["n"], x["cat"] = w[1], f"Open Ended Schemes({w[2]})"; x["f"] = w[1] + " Regular Plan Growth"
        m = re.match(r"(Open Ended|Close Ended|Interval Fund)\s*Schemes?\s*\((.*)\)", x["cat"], re.I)
        if not m or m.group(1).lower() != "open ended": continue
        if BAD.search(plain(x["f"])): continue
        x["n"] = NOTE.sub("", x["n"]).strip()
        if (today - dt.date.fromisoformat(x["d"])).days > 14: continue
        x["k"] = canon(m.group(2).strip(), x["n"])
        x["p"] = "D" if re.search(r"DIRECT", x["f"], re.I) else "R"
        x["pk"] = bool(re.search(r"DIRECT|REGULAR", x["f"], re.I))    # False: AMFI left the plan blank, see tidy()
        out.append(x)
    return out


OPT_NOISE = re.compile(r"\b(direct|regular|plan|option|growth|idcw|income distribution|cum capital withdrawal|capital withdrawal|dividend|payout|pay out|re-?investment|re-?invest|bonus|daily|weekly|fortnightly|monthly|quarterly|half[- ]?yearly|semi[- ]?annual|annual|annually|yearly|periodic|sweep|transfer|of|and)\b", re.I)
OPT_BAD = re.compile(r"SEGREGATED|UNCLAIMED|FIXED MATURITY|FMP|INTERVAL|CAPITAL PROTECTION|CLOSE ENDED", re.I)


def opt_key(x):
    return x["a"] + "|" + re.sub(r"[^a-z0-9]", "", OPT_NOISE.sub(" ", plain(x["f"]).lower()))


def opt_label(f):
    f = plain(f)
    if re.search(r"BONUS", f, re.I): return "Bonus"
    if re.search(r"IDCW|INCOME DISTRIBUTION|DIVIDEND", f, re.I):
        fr = re.search(r"(daily|weekly|fortnightly|monthly|quarterly|half[- ]?yearly|semi[- ]?annual|annual|yearly)", f, re.I)
        kind = "Reinvest" if re.search(r"RE-?INVEST", f, re.I) else ("Payout" if re.search(r"PAY ?OUT", f, re.I) else "")
        fq = fr.group(1).title().replace("Half Yearly", "Half-yearly").replace("Halfyearly", "Half-yearly") if fr else ""
        return " ".join(x for x in ["IDCW", fq, kind] if x)
    if re.search(r"PAYOUT|REINVEST", f, re.I): return "IDCW Reinvest" if re.search(r"REINVEST", f, re.I) else "IDCW Payout"
    return None


def build_options(all_rows, selected):
    """Other options (IDCW payout/reinvest, bonus) of each growth scheme, from the same AMFI file: code, label, latest NAV."""
    today = dt.date.today()
    grow = {}
    for x in selected: grow[(opt_key(x), x["p"])] = x["c"]
    out = {}
    for x in all_rows:
        m = re.match(r"(Open Ended)\s*Schemes?", x["cat"], re.I)
        if not m or OPT_BAD.search(plain(x["f"]) + " " + x["cat"]): continue
        if (today - dt.date.fromisoformat(x["d"])).days > 14: continue
        lab = opt_label(x["f"])
        if not lab: continue
        p = "D" if re.search(r"DIRECT", x["f"], re.I) else "R"
        g = grow.get((opt_key(x), p))
        if not g or g == x["c"]: continue
        out.setdefault(g, []).append({"c": x["c"], "o": lab, "nav": x["nav"], "d": x["d"]})
    for g in out: out[g].sort(key=lambda e: (e["o"], e["c"]))
    json.dump({"at": NOW, "rows": out}, open(f"{OUT}/options.json", "w"), separators=(",", ":"))
    LOG.append(f"options: {sum(len(v) for v in out.values())} IDCW/bonus options linked to {len(out)} growth schemes")


LASTERR = [""]
UNITS = (2, 5, 10, 20, 50, 100, 1000)       # usual changes of a unit's face value


def units(q):
    """(called with new NAV / old NAV) 10 when a NAV fell to about a tenth overnight, 0.1 when it rose ten times, None when the jump does not look like a change of units"""
    for k in UNITS:
        if abs(q * k - 1) < (0.03 if k < 10 else 0.06): return k
        if k >= 10 and abs(q / k - 1) < 0.06: return 1 / k         # a NAV that only doubles is a real gain (a written-off bond that paid), not units
    return None


def clean(pts, code=None):
    """Drop bad NAV points in the source history. 1) a point far from both neighbours that agree with each other is a typo; 2) a unit split or a change of face value (the NAV drops to a tenth, a hundredth...) rescales the older NAVs, so the history stays whole;
       3) any other lasting jump of over 40% in a day (merger, wrong scale) cuts the history there, so returns never span it."""
    if len(pts) < 3: return pts
    keep = [pts[0]]
    for i in range(1, len(pts) - 1):
        a, b, c = keep[-1][1], pts[i][1], pts[i + 1][1]
        if a > 0 and c > 0 and b > 0 and (b / a > 1.5 or b / a < 0.67) and 0.8 < c / a < 1.25: continue
        keep.append(pts[i])
    keep.append(pts[-1])
    cut, f, scaled = 0, 1.0, {}
    for i in range(len(keep) - 1, 0, -1):
        a, b = keep[i - 1][1], keep[i][1]
        if a > 0 and b > 0 and (b / a > 1.4 or b / a < 0.71):
            u = units(b / a)
            if not u: cut = i; CUTS.add(str(code)); break
            f /= u; SPLIT[0] += 1
        if f != 1.0: scaled[i - 1] = f
    if scaled: keep = [(d, v * scaled.get(i, 1.0)) for i, (d, v) in enumerate(keep)]
    CLEANED[0] += (len(pts) - len(keep)) > 0 or cut > 0
    return keep[cut:]


AGAIN = 20; PAUSE = float(os.environ.get("PAUSE", "1") or 1); SKIP = []      # minutes for the second try of funds that gave no answer; PAUSE=0 only for tests
CLEANED = [0]; SPLIT = [0]; CUTS = set(); KIND_OF = {}      # KIND_OF: category mfapi.in gives for each scheme read


def hist(code):
    for i in range(3):
        try:
            r = requests.get(f"https://api.mfapi.in/mf/{code}", headers=UA, timeout=40)
            LASTERR[0] = f"HTTP {r.status_code}: {r.text[:120]!r}"
            if r.status_code == 200:
                j = r.json()
                data = j.get("data") or []
                KIND_OF[str(code)] = (j.get("meta") or {}).get("scheme_category") or ""
                pts = []
                for q in data:
                    try: pts.append((dt.datetime.strptime(q["date"], "%d-%m-%Y").date(), float(q["nav"])))
                    except Exception: pass
                pts.sort()
                return clean(pts, code)
        except Exception as e: LASTERR[0] = repr(e)[:160]
        time.sleep(1.5 * (i + 1))
    return None


# ---- funds that got a new scheme code when one fund house bought another: the years before are filed under the old code ----
OLDHOUSE = {"HSBC": r"L ?& ?T", "Sundaram": r"Principal", "LIC": r"IDBI", "Baroda": r"BNP Paribas|Baroda", "Edelweiss": r"JP ?Morgan", "PGIM": r"DHFL|Deutsche|DWS|Pramerica"}
NAMES = []; PAST = {}; JOINED = []


def past(code):
    if code not in PAST: PAST[code] = [q for q in (hist(code) or []) if q[1] and q[1] > 0]; time.sleep(0.1)     # some closed schemes end on a NAV of 0
    return PAST[code]


def join_past(x, p):
    """p with the older years in front. Used only when a history starts late at a NAV that is not a launch price (10, 100, 1000), and only when an old scheme of
    the bought fund house has the same category and plan, stops within 10 days before, and ends at the same NAV (4% for equity and hybrid, 1% for debt)."""
    d0, v0 = p[0]
    if d0 < dt.date(2016, 1, 1) or any(abs(v0 / k - 1) < 0.05 for k in (10, 100, 1000)): return p
    house = next((v for k, v in OLDHOUSE.items() if x["a"].lower().startswith(k.lower())), None)
    if not house: return p
    if not NAMES:
        r = requests.get("https://api.mfapi.in/mf", headers=UA, timeout=120); r.raise_for_status()
        NAMES.extend((str(q["schemeCode"]), q["schemeName"] or "") for q in r.json())
        LOG.append(f"mfapi list of all schemes, old ones included: {len(NAMES)}")
    direct = x["p"] == "D"; tol = 0.04 if re.search(r"Equity|Hybrid|Solution|Fund of", x["k"]) else 0.01; best = None
    for c, n in NAMES:
        if c == x["c"] or not re.match(r"\s*(" + house + r")", n, re.I) or not re.search(r"growth|cumulative", n, re.I): continue
        if BAD.search(plain(n)) or re.search(r"series|fixed|\bplan [a-z]\b", n, re.I) or bool(re.search(r"direct", n, re.I)) != direct: continue
        q = past(c)
        if len(q) < 30: continue
        gap = (d0 - q[-1][0]).days; off = abs(v0 / q[-1][1] - 1)
        if not 0 < gap <= 10 or off > tol: continue
        if canon(re.sub(r"^.*?\((.*)\)$", r"\1", KIND_OF.get(c, "")), n) != x["k"]: continue
        if best is None or (len(q), -off) > best[0]: best = ((len(q), -off), c, q)
    if not best: LOST.append(f"{x['n']} {x['p']} ({x['c']})"); x["late"] = True; return p
    JOINED.append(f"{x['n']} {x['p']} ({x['c']} from {best[1]})")
    return best[2] + p


LOST = []


def thin(pts):
    """daily for the last 100 days, weekly (last point of the ISO week) up to 2 years, monthly (last point of the month) up to 10 years,
    plus the NAV each yearly return starts from, so the chart and the SIP back-test start on the right day"""
    if not pts: return pts
    last = pts[-1][0]; ds = [d for d, _ in pts]
    keep, wk, mo, start = [], {}, {}, {}
    for m in (24, 36, 48, 60, 84, 120):
        t = back(last, m); j = bisect.bisect_right(ds, t) - 1
        if j >= 0 and (t - ds[j]).days <= 10: start[ds[j]] = pts[j][1]
    for d, v in pts:
        age = (last - d).days
        if age > 3653 + 45: continue
        if age <= 100: keep.append((d, v))
        elif age <= 730: wk[d.isocalendar()[:2]] = (d, v)
        else: mo[(d.year, d.month)] = (d, v)
    return sorted({**start, **dict(mo.values()), **dict(wk.values()), **dict(keep)}.items())


EPOCH = dt.date(2000, 1, 1)


def enc(pts):
    return {"d": [(d - EPOCH).days for d, v in pts], "v": [round(v, 4) for d, v in pts]}


def dec(s):
    return [(EPOCH + dt.timedelta(days=x), v) for x, v in zip(s["d"], s["v"])]


# ---- risk ratios (from 3 years of month-end NAVs) and rolling returns (from the full history) ----
RF = 6.5          # risk-free rate, % a year
BMK = {}
BML = {"NIFTY50": "Nifty 50", "NIFTY500": "Nifty 500", "NIFTYMID150": "Nifty Midcap 150", "NIFTYSML250": "Nifty Smallcap 250", "SENSEX": "Sensex"}


def load_bm():
    for n in BML:
        try:
            rows = []
            for ln in csv.DictReader(open(f"data/prices/{n}.csv")):
                try: rows.append((dt.date.fromisoformat(ln["Date"][:10]), float(ln["Close"])))
                except Exception: pass
            if len(rows) > 200: BMK[n] = sorted(rows)
        except Exception as e:
            LOG.append(f"benchmark {n}: {e!r}"[:120])
    LOG.append("benchmarks loaded: " + ", ".join(f"{k} {len(v)}" for k, v in BMK.items()))


def bm_for(k, n):
    k = (k or "").lower(); n = (n or "").lower()
    if "sensex" in n and "next" not in n: return "SENSEX"
    if "midcap 150" in n: return "NIFTYMID150"
    if "smallcap 250" in n: return "NIFTYSML250"
    if re.search(r"nifty ?500\b(?! (value|equal|momentum|quality|multicap))", n): return "NIFTY500"
    if re.search(r"nifty ?50\b(?! (value|equal|arbitrage|momentum|quality|next|shariah|dividend))", n): return "NIFTY50"
    if "large & mid" in k or "large and mid" in k: return "NIFTY500"
    if "large cap" in k: return "NIFTY50"
    if "mid cap" in k: return "NIFTYMID150"
    if "small cap" in k: return "NIFTYSML250"
    if k.startswith("equity scheme") or "elss" in k or "aggressive hybrid" in k: return "NIFTY500"
    return None


def mends(pts):
    m = {}
    for d, v in pts: m[(d.year, d.month)] = (d, v)
    return sorted(m.items())


def risk_stats(p, bm):
    ms = mends(p)
    if ms and (ms[-1][1][0] + dt.timedelta(days=4)).month == ms[-1][1][0].month: ms = ms[:-1]   # drop a month that is still running, so a 2-day month never counts as a full monthly return
    fm = ms[-37:]
    if len(fm) < 13: return None    # at least 12 monthly returns; newer funds get a shorter window, shown on the page as 'nm' months
    pk = [x[0] for x in fm]
    fr = [fm[i][1][1] / fm[i - 1][1][1] - 1 for i in range(1, len(fm))]
    rf = RF / 100 / 12
    mean = sum(fr) / len(fr); sd = statistics.stdev(fr)
    o = {"nm": len(fr), "mn": round(mean * 1200, 2), "sd": round(sd * math.sqrt(12) * 100, 2)}
    if sd > 1e-9: o["sh"] = round((mean - rf) / sd * math.sqrt(12), 2)
    dd = math.sqrt(sum(min(0, r - rf) ** 2 for r in fr) / len(fr))
    if dd > 1e-9: o["so"] = round((mean - rf) / dd * math.sqrt(12), 2)
    srt = sorted(fr)
    o["pm"] = round(sum(1 for r in fr if r > 0) / len(fr) * 100, 1)       # share of months with a gain
    o["bo"] = round(srt[-1] * 100, 2); o["wo"] = round(srt[0] * 100, 2)  # best and worst month
    o["va"] = round(srt[max(0, int(len(srt) * 0.05))] * 100, 2)         # historical 95% monthly value at risk: the 5th-percentile month
    o["ds"] = round(dd * math.sqrt(12) * 100, 2)                         # downside deviation, annualised
    pkv, mdd = fm[0][1][1], 0
    for _, (_, v) in fm:
        pkv = max(pkv, v); mdd = min(mdd, v / pkv - 1)
    o["md"] = round(mdd * 100, 1)                                        # worst fall from a peak on month-end NAVs
    if bm:
        bmm = {k: v for k, (d, v) in mends(bm)}
        f2, b2 = [], []
        for i in range(1, len(fm)):
            a, b = bmm.get(pk[i - 1]), bmm.get(pk[i])
            if a and b: f2.append(fr[i - 1]); b2.append(b / a - 1)
        if len(f2) >= 24:
            mf = sum(f2) / len(f2); mb = sum(b2) / len(b2)
            vb = statistics.pvariance(b2); vf = statistics.pvariance(f2)
            cov = sum((x - mf) * (y - mb) for x, y in zip(f2, b2)) / len(f2)
            if vb > 1e-12:
                beta = cov / vb
                o["be"] = round(beta, 2)
                o["al"] = round(((mf - rf) - beta * (mb - rf)) * 1200, 2)
                if vf > 1e-12: o["r2"] = round(cov * cov / (vb * vf), 3)
                ex = [x - y for x, y in zip(f2, b2)]
                te = statistics.stdev(ex)
                o["te"] = round(te * math.sqrt(12) * 100, 2)
                if te > 1e-9: o["ir"] = round(sum(ex) / len(ex) / te * math.sqrt(12), 2)
                up = [(x, y) for x, y in zip(f2, b2) if y > 0]; dn = [(x, y) for x, y in zip(f2, b2) if y < 0]
                if len(up) >= 6: o["uc"] = round(sum(x for x, y in up) / sum(y for x, y in up) * 100, 1)
                if len(dn) >= 6: o["dc"] = round(sum(x for x, y in dn) / sum(y for x, y in dn) * 100, 1)
                o["m"] = len(f2)
    return o


def rolling(p):
    """rolling returns of one plan: one window ending on every NAV date, (end NAV / start NAV) ^ (365 / days) - 1, the same way as Monthly Comps.
    The chart keeps month ends only. "k" is what Monthly Comps shows: windows ending in the last 3, 5 or 10 years up to the last completed month end."""
    ds = [d for d, _ in p]; vs = [v for _, v in p]; out = {}; last = ds[-1]
    ends = {d for _, (d, _) in mends(p)}
    asof = last.replace(day=1) - dt.timedelta(days=1)
    for N in (1, 2, 3, 4, 5, 7, 10):
        vals, days, ser, cm = [], [], [], []
        look = {1: 36, 3: 60, 5: 120}.get(N); s0 = back(asof, look) if look else None
        for e, (d, v) in enumerate(p):
            t = back(d, 12 * N); i = bisect.bisect_right(ds, t) - 1
            if i < 0 or i == e or (t - ds[i]).days > 10: continue
            c = ((v / vs[i]) ** (365 / (d - ds[i]).days) - 1) * 100 if N > 1 else (v / vs[i] - 1) * 100
            vals.append(c)
            if d in ends: days.append((d - EPOCH).days); ser.append(round(c, 1))
            if s0 and s0 <= d <= asof: cm.append(c)
        if len(ser) < 12: continue
        sv = sorted(vals); n = len(sv)
        edges = [0, 8, 12, 15, 20]; b = [0] * 6
        for x in vals: b[sum(1 for e in edges if x >= e)] += 1
        o = {"n": n, "min": round(sv[0], 2), "max": round(sv[-1], 2), "med": round(sv[n // 2], 2), "avg": round(sum(vals) / n, 2),
             "pos": round(100 * sum(1 for x in vals if x > 0) / n, 1), "b": [round(100 * x / n, 1) for x in b], "day": 1}
        if s0 and ds[0] <= s0 + dt.timedelta(days=10) and len(cm) >= 20: o["k"] = [round(sum(cm) / len(cm), 2), round(max(cm), 2), round(min(cm), 2), asof.isoformat(), look // 12]
        if N > 1: o["d"] = days; o["v"] = ser
        out["w%d" % N] = o
    return out


def at(pts, d):
    """last NAV on or before date d, only if it is no more than 10 days older"""
    best = None
    for x, v in pts:
        if x <= d: best = (x, v)
        else: break
    return best[1] if best and (d - best[0]).days <= 10 else None


def at_last(pts, d):
    best = None
    for x, v in pts:
        if x <= d: best = (x, v)
        else: break
    return best if best and (d - best[0]).days <= 10 else None


PERIODS = (("r1", 1), ("r3", 3), ("r6", 6), ("y1", 12), ("y2", 24), ("y3", 36), ("y4", 48), ("y5", 60), ("y7", 84), ("y10", 120))      # months (add new ones at the end: bz.json keeps this order)
LONG = PERIODS[2:]      # start NAVs saved in bz.json, in this order
WINDOW = 16             # days a full run stays good for: it runs weekly, so one missed run is covered


def back(d, months):
    """the same calendar day, so many months earlier (the last day of that month when it is shorter)"""
    y, m = divmod(d.year * 12 + d.month - 1 - months, 12)
    end = ((dt.date(y + (m == 11), (m + 1) % 12 + 1, 1)) - dt.timedelta(days=1)).day
    return dt.date(y, m + 1, min(d.day, end))


def ret(nav, v0, last, months):
    t = nav / v0
    return round((t ** (365 / (last - back(last, months)).days) - 1) * 100, 2) if months > 12 else round((t - 1) * 100, 2)


def start_navs(pts):
    """[last date, [[start NAV of each LONG period] for a latest NAV 0, 1, ... WINDOW-1 days after the last date]]"""
    ds = [d for d, _ in pts]; last = ds[-1]; out = []
    for i in range(WINDOW):
        row = []
        for _, months in LONG:
            t = back(last + dt.timedelta(days=i), months); j = bisect.bisect_right(ds, t) - 1
            row.append(pts[j][1] if j >= 0 and (t - ds[j]).days <= 10 else None)
        out.append(row)
    return [last.isoformat(), out]


def stats(pts):
    if len(pts) < 5: return {}
    last, nav = pts[-1]
    o = {}
    v0 = at(pts, last - dt.timedelta(days=7))
    if v0 and v0 > 0: o["w1"] = round((nav / v0 - 1) * 100, 2)
    for k, months in PERIODS:
        v0 = at(pts, back(last, months))
        if v0 and v0 > 0: o[k] = ret(nav, v0, last, months)
    b = at_last(pts, dt.date(last.year - 1, 12, 31))
    if b and b[1] > 0:
        o["yb"] = [b[0].isoformat(), b[1]]
        o["ytd"] = round((nav / b[1] - 1) * 100, 2)
    w = [(d, v) for d, v in pts if (last - d).days <= 365 * 3]
    wk = {}
    for d, v in w: wk[d.isocalendar()[:2]] = v
    s = list(wk.values())
    if len(s) > 26:
        r = [math.log(s[i] / s[i - 1]) for i in range(1, len(s)) if s[i - 1] > 0 and s[i] > 0]
        if len(r) < 20: return o
        m = sum(r) / len(r); sd = (sum((x - m) ** 2 for x in r) / (len(r) - 1)) ** 0.5
        o["vol"] = round(sd * math.sqrt(52) * 100, 2)
        peak, dd = s[0], 0
        for v in s:
            peak = max(peak, v); dd = min(dd, v / peak - 1)
        o["dd"] = round(dd * 100, 1)
        yrs = (w[-1][0] - w[0][0]).days / 365
        if yrs > 1 and s[0] > 0:
            cagr = (s[-1] / s[0]) ** (1 / yrs) - 1
            o["sh"] = round((cagr - 0.065) / (sd * math.sqrt(52)), 2) if sd > 0 else None
    return o


def fund_sizes():
    """AMFI fund size per scheme code (one plan and option), written by fetch_amfi_extra.py"""
    try: x = json.load(open(f"{OUT}/extra.json"))
    except Exception: return {}
    return x.get("aumc_plan") or x.get("aumc") or {}


def rank(index):
    """category medians and rank for 1, 2, 3, 4, 5, 7 and 10 years, within the same plan; extra options of a fund (x) are left out"""
    by = {}
    for r in index:
        for key in ("y1", "y2", "y3", "y4", "y5", "y7", "y10"):
            for t in "rnm": r.pop(key + t, None)
        if not r.get("x"): by.setdefault((r["k"], r["p"]), []).append(r)
    for L in by.values():
        for key in ("y1", "y2", "y3", "y4", "y5", "y7", "y10"):
            v = sorted(r[key] for r in L if r.get(key) is not None)
            if not v: continue
            med = v[len(v) // 2]
            for r in L:
                if r.get(key) is not None:
                    r[key + "r"] = 1 + sum(1 for q in v if q > r[key]); r[key + "n"] = len(v); r[key + "m"] = med


def tidy(index, meta):
    """1) AMFI leaves plan and option blank for some schemes (Motilal Oswal Midcap, HSBC Small Cap...), so direct, regular and IDCW all look the same.
          Of such a group the two largest by fund size are the growth options, and the direct plan is the one with the higher return in EVERY period
          (it costs less). Checked on 1,364 funds whose labels are known. If the returns are missing, equal or mixed, nothing is guessed.
       2) A fund listed more than once under the same plan keeps one row; the others get x=1. They stay in the file, because saved portfolios
          and links use their codes, but lists, averages and ranks skip them.
       Rows changed or left undecided are named in log.txt."""
    size = fund_sizes(); A = lambda r: size.get(r["c"]) or 0
    groups = {}
    for r in index:
        r.pop("x", None)
        x = meta.get(r["c"])
        if x: r["p"] = x["p"]
        groups.setdefault((r["a"], re.sub(r"[^a-z0-9]", "", r["n"].lower()), r["k"]), []).append(r)
    known = lambda r: meta[r["c"]]["pk"] if r["c"] in meta else True
    growth = lambda r: bool(r["c"] in meta and re.search(r"GROWTH", meta[r["c"]]["f"], re.I))
    fixed, unsure, extra = [], [], 0
    for L in groups.values():
        blank = [r for r in L if not known(r)]
        if len(blank) >= 2 and not any(r["p"] == "D" for r in L):
            a, b = sorted(blank, key=A, reverse=True)[:2]
            gap = [a[k] - b[k] for k in ("y1", "y3", "y5") if a.get(k) is not None and b.get(k) is not None]
            tot = sum(A(r) for r in blank)
            ok = gap and A(b) > 0 and (A(a) + A(b)) / tot >= 0.9 and (all(0.03 <= g <= 3 for g in gap) or all(-3 <= g <= -0.03 for g in gap))
            if not ok:
                unsure.append(L[0]["n"]); continue
            d = a if gap[0] > 0 else b
            d["p"] = "D"; fixed.append(f"{d['n']} ({d['c']})")
        for p in "DR":
            S = [r for r in L if r["p"] == p]
            if len(S) < 2: continue
            S.sort(key=lambda r: (growth(r), A(r), r.get("y3") or r.get("y1") or -99), reverse=True)
            for r in S[1:]: r["x"] = 1; extra += 1
    rank(index)
    LOG.append(f"plan worked out for {len(fixed)} direct plans AMFI does not label: " + "; ".join(fixed))
    LOG.append(f"categories: {len(set(x['cat'] for x in meta.values()))} in AMFI's file, {len(set(r['k'] for r in index))} after joining old and new names")
    LOG.append(f"plan not clear, shown as regular ({len(unsure)}): " + "; ".join(unsure))
    LOG.append(f"extra rows of the same fund and plan, kept out of lists and ranks: {extra}")


def load_cat_files():
    store = {}
    try: idx = json.load(open(f"{OUT}/index.json"))
    except Exception: return store, None
    for c in idx.get("cats", []):
        try:
            for x in json.load(open(f"{OUT}/{c['f']}.json"))["s"]:
                store[x["c"]] = x
        except Exception: pass
    return store, idx


def main():
    allr = parse_amfi()
    rows = select(allr)
    try: build_options(allr, rows)
    except Exception as e: LOG.append(f"options failed: {e!r}"[:300])
    if LIMIT: rows = rows[:LIMIT]
    LOG.append(f"AMFI: {len(rows)} open-ended growth schemes with a recent NAV")
    if not rows: raise SystemExit("no schemes selected, see log")
    meta = {x["c"]: x for x in rows}
    if MODE == "daily":
        store, idx = load_cat_files()
        if not idx: raise SystemExit("no saved index yet: run mode full first")
        n = 0; nolong = 0
        try: BZ = json.load(open(f"{OUT}/bz.json"))["z"]
        except Exception: BZ = {}
        for r in idx["rows"]:
            x = meta.get(r["c"]); s = store.get(r["c"])
            if not x or not s: continue
            h = dec(s)
            d = dt.date.fromisoformat(x["d"])
            if d > h[-1][0]: h.append((d, x["nav"]))
            elif d < h[-1][0]: continue
            prev = h[-2][1] if len(h) > 1 else None
            st = stats(h)
            r["nav"], r["d"] = h[-1][1], h[-1][0].isoformat()
            r["d1"] = round((h[-1][1] / prev - 1) * 100, 2) if prev else None
            for k in ("w1", "r1", "r3"):
                if k in st: r[k] = st[k]
            z = BZ.get(r["c"]); last, nav = h[-1]
            off = (last - dt.date.fromisoformat(z[0])).days if z else -1
            if 0 <= off < len(z[1] if z else []):
                for (k, months), v0 in zip(LONG, z[1][off]):
                    if v0 and v0 > 0: r[k] = ret(nav, v0, last, months)
                    else: r.pop(k, None)
            else: nolong += 1
            yb = r.get("yb")
            if yb and int(yb[0][:4]) == h[-1][0].year - 1 and yb[1] > 0:
                r["ytd"] = round((h[-1][1] / yb[1] - 1) * 100, 2)
            else:
                r.pop("yb", None); r.pop("ytd", None)
            n += 1
        tidy(idx["rows"], meta)
        idx["at"] = NOW
        json.dump(idx, open(f"{OUT}/index.json", "w"), separators=(",", ":"))
        LOG.append(f"daily update: NAV and all returns refreshed for {n - nolong} of {n} schemes" + (f"; 6-month to 10-year returns NOT refreshed for {nolong}: run mode full" if nolong else ""))
        return
    probe = hist(rows[0]["c"]) if rows else None
    LOG.append(f"mfapi probe (scheme {rows[0]['c']}): {len(probe) if probe else 'FAILED, ' + LASTERR[0]} points")
    if not probe: raise SystemExit("mfapi.in is not reachable, see log")

    def job(x):
        p = hist(x["c"]); time.sleep(0.2)
        return x, p

    missed = []
    def results(ex):
        # mfapi.in refuses some requests when it is busy. Those funds are asked again after all the others, slowly, for up to AGAIN minutes,
        # so a fund never leaves the site because of one bad moment
        for x, p in ex.map(job, rows):
            if p is None or len(p) < 10: missed.append(x)
            else: yield x, p
        todo, stop, back = missed[:], time.time() + AGAIN * 60, 0
        for wait in (30, 90, 180):
            if not todo or time.time() > stop: break
            time.sleep(wait * PAUSE); left = []
            for x in todo:
                p = hist(x["c"]) if time.time() < stop else None; time.sleep(0.5 * PAUSE)
                if p and len(p) >= 10: back += 1; yield x, p
                elif p is None: left.append(x)
                else: yield x, p               # the source answered: a new fund with a few days of NAV, left out below as before
            todo = left
        LOG.append(f"asked again at the end: {len(missed)} funds, {back} came back, {len(todo)} still without an answer")
        for x in todo: yield x, None
    was, wasidx = load_cat_files(); wasrow = {q["c"]: q for q in (wasidx or {}).get("rows", [])}
    try: wasbz = json.load(open(f"{OUT}/bz.json"))["z"]
    except Exception: wasbz = {}
    try: wasrisk = json.load(open(f"{OUT}/risk.json"))["rows"]
    except Exception: wasrisk = {}
    kept = []
    cats, index, done, skipped = {}, [], 0, 0
    BASES = {}; RISK = {}; load_bm(); os.makedirs(f"{OUT}/roll", exist_ok=True); nroll = 0
    try:                       # Monthly Comps page: month-end comparison tables, see mf_comps.py. A fault there never stops the NAV run
        from mf_comps import Comps
        comps = Comps(OUT, LOG)
    except Exception as e: comps = None; LOG.append(f"comps not built: {e!r}"[:200])
    try:                       # every daily NAV of the last 10 years, see mf_navs.py. A fault there never stops the NAV run
        from mf_navs import Navs
        navs = Navs(OUT, LOG)
    except Exception as e: navs = None; LOG.append(f"daily NAVs not built: {e!r}"[:200])
    with ThreadPoolExecutor(max_workers=4) as ex:
        for x, p in results(ex):
            done += 1
            if done % 250 == 0: print(f"{done}/{len(rows)}", flush=True)
            try:
                p = [(d, v) for d, v in (p or []) if v and v > 0]
                nd = dt.date.fromisoformat(x["d"])
                if p and nd > p[-1][0]: p.append((nd, x["nav"]))        # mfapi.in can be a day behind AMFI
                if len(p) < 10:
                    old = wasrow.get(x["c"])
                    if old and x["c"] in was and old.get("k") == x["k"]:      # no answer today: keep what was saved last time, the next daily update brings its NAV up to date
                        index.append(old); cats.setdefault(x["k"], []).append(was[x["c"]]); kept.append(f"{x['n'][:50]} {x['p']} ({x['c']})")
                        if x["c"] in wasbz: BASES[x["c"]] = wasbz[x["c"]]
                        if x["c"] in wasrisk: RISK[x["c"]] = wasrisk[x["c"]]
                    else: skipped += 1; SKIP.append(f"{x['n'][:50]} {x['p']} ({x['c']})")
                    continue
                try: p = join_past(x, p)
                except Exception as e: LOG.append(f"older history {x['c']}: {e!r}"[:160])
                BASES[x["c"]] = start_navs(p)
                st = stats(p); small = thin(p)
                prev = p[-2][1] if len(p) > 1 else None
                row = {"c": x["c"], "n": x["n"], "a": x["a"], "k": x["k"], "p": x["p"], "nav": p[-1][1], "d": p[-1][0].isoformat(), "i": x["isin"], "inc": p[0][0].isoformat(),
                       "d1": round((p[-1][1] / prev - 1) * 100, 2) if prev else None, **st}
                index.append(row)
                try:
                    bmn = bm_for(x["k"], x["n"]); rs = risk_stats(p, BMK.get(bmn))
                    if rs:
                        if bmn and "be" in rs: rs["bm"] = BML[bmn]
                        RISK[x["c"]] = rs
                    ro = rolling(p)
                    if ro: json.dump(ro, open(f"{OUT}/roll/{x['c']}.json", "w"), separators=(",", ":")); nroll += 1
                except Exception as e:
                    LOG.append(f"risk/rolling {x['c']}: {e!r}"[:140])
                cats.setdefault(x["k"], []).append({"c": x["c"], **enc(small)})
                if x["c"] in CUTS: x["late"] = True          # the first NAV kept is not the launch
                if comps: comps.add(x, p)
                if navs: navs.add(x["c"], p)
            except Exception as e:
                skipped += 1; LOG.append(f"skipped {x['c']}: {e!r}"[:140])
    LOG.append(f"NAV history cleaned (bad point removed or cut at a jump): {CLEANED[0]} schemes; {SPLIT[0]} unit splits adjusted")
    LOG.append(f"older history found under a former scheme code: {len(JOINED)}: " + "; ".join(JOINED))
    if LOST: LOG.append(f"starts late and no older code found: {len(LOST)}: " + "; ".join(LOST))
    LOG.append(f"full: history for {len(index)} of {len(rows)} schemes ({len(kept)} kept from the last run, {skipped} skipped)")
    if kept: LOG.append("kept from the last run: " + "; ".join(kept[:60]))
    if SKIP: LOG.append("left out, no or too little history: " + "; ".join(SKIP[:100]))
    tidy(index, meta)
    clist = []
    for i, (k, L) in enumerate(sorted(cats.items())):
        f = f"c_{i}"
        json.dump({"k": k, "s": L}, open(f"{OUT}/{f}.json", "w"), separators=(",", ":"))
        clist.append({"k": k, "f": f, "n": len(L)})
    keep = {c["f"] for c in clist}
    for fn in os.listdir(OUT):
        if re.match(r"c_\d+\.json$", fn) and fn[:-5] not in keep: os.remove(f"{OUT}/{fn}")
    json.dump({"at": NOW, "n": len(index), "cats": clist, "rows": index}, open(f"{OUT}/index.json", "w"), separators=(",", ":"))
    json.dump({"at": NOW, "z": BASES}, open(f"{OUT}/bz.json", "w"), separators=(",", ":"))
    try:
        if comps: comps.save(index)
    except Exception as e: LOG.append(f"comps not saved: {e!r}"[:300])
    try:
        if navs: navs.save()
    except Exception as e: LOG.append(f"daily NAVs not saved: {e!r}"[:300])
    BMS = {}
    for key, bpts in BMK.items():
        try:
            bs = risk_stats(bpts, None)
            if bs: BMS[BML[key]] = bs
        except Exception as e: LOG.append(f"benchmark stats {key}: {e!r}"[:120])
    json.dump({"at": NOW, "rf": RF, "rows": RISK, "bms": BMS}, open(f"{OUT}/risk.json", "w"), separators=(",", ":"))
    LOG.append(f"risk ratios: {len(RISK)} schemes ({sum(1 for v in RISK.values() if 'be' in v)} with beta and alpha); rolling returns: {nroll} files")
    LOG.append(f"index: {len(index)} schemes in {len(clist)} categories; files {sum(os.path.getsize(f'{OUT}/{c['f']}.json') for c in clist) // 1000} KB")


try:
    main()
except BaseException:
    import traceback
    LOG.append("ERROR: " + traceback.format_exc()[-600:])
    raise
finally:
    open(f"{OUT}/log.txt", "w").write(NOW + f" UTC mode={MODE}\n" + "\n".join(LOG) + "\n")
    print("\n".join(LOG))
