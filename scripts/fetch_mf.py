"""Mutual fund NAVs for every open-ended growth scheme in India.
Sources: AMFI NAVAll.txt (every scheme's latest NAV, category and fund house) and mfapi.in (full NAV history per scheme, free, built on AMFI data).
Writes: data/mf/index.json            one compact row per scheme (name, fund house, category, plan, NAV, returns, risk) for search, lists and ranking
        data/mf/c_<n>.json            NAV history for every scheme of one category, thinned for charts: daily for the last 100 days, weekly up to 2 years,
                                      monthly up to 5 years (dates as days since 2000-01-01). Returns are always computed from the full history, not the thinned one.
MODE=full   (default) download every scheme's history from mfapi.in (slow, run weekly); recomputes everything
MODE=daily  fast: reads AMFI's latest NAV and refreshes NAV, 1-day change and every return period (1M, 3M, 6M, 1Y, 3Y, 5Y) and the category ranks in index.json.
            The starting NAVs for the next 10 days are saved by the full run in bz.json, so the returns match a site that recalculates every day.
            Return periods count back by calendar date (same day 1, 3, 6, 12, 36 or 60 months earlier), the way fund houses and Value Research do.
Env: LIMIT=N for a test run. Returns over 1 year are annualised (CAGR)."""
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


def select(rows):
    today = dt.date.today()
    out = []
    for x in rows:
        m = re.match(r"(Open Ended|Close Ended|Interval Fund)\s*Schemes?\s*\((.*)\)", x["cat"], re.I)
        if not m or m.group(1).lower() != "open ended": continue
        if BAD.search(x["f"]): continue
        if (today - dt.date.fromisoformat(x["d"])).days > 14: continue
        x["k"] = m.group(2).strip()
        x["p"] = "D" if re.search(r"DIRECT", x["f"], re.I) else "R"
        out.append(x)
    return out


OPT_NOISE = re.compile(r"\b(direct|regular|plan|option|growth|idcw|income distribution|cum capital withdrawal|capital withdrawal|dividend|payout|pay out|re-?investment|re-?invest|bonus|daily|weekly|fortnightly|monthly|quarterly|half[- ]?yearly|semi[- ]?annual|annual|annually|yearly|periodic|sweep|transfer|of|and)\b", re.I)
OPT_BAD = re.compile(r"SEGREGATED|UNCLAIMED|FIXED MATURITY|FMP|INTERVAL|CAPITAL PROTECTION|CLOSE ENDED", re.I)


def opt_key(x):
    return x["a"] + "|" + re.sub(r"[^a-z0-9]", "", OPT_NOISE.sub(" ", x["f"].lower()))


def opt_label(f):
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
        if not m or OPT_BAD.search(x["f"] + " " + x["cat"]): continue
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


def clean(pts):
    """Drop bad NAV points in the source history. 1) a point far from both neighbours that agree with each other is a typo; 2) a lasting level jump of over 40% in a day (unadjusted bonus, merger, scale change) cuts the history there, so returns never span it."""
    if len(pts) < 3: return pts
    keep = [pts[0]]
    for i in range(1, len(pts) - 1):
        a, b, c = keep[-1][1], pts[i][1], pts[i + 1][1]
        if a > 0 and c > 0 and b > 0 and (b / a > 1.5 or b / a < 0.67) and 0.8 < c / a < 1.25: continue
        keep.append(pts[i])
    keep.append(pts[-1])
    cut = 0
    for i in range(1, len(keep)):
        a, b = keep[i - 1][1], keep[i][1]
        if a > 0 and b > 0 and (b / a > 1.4 or b / a < 0.71): cut = i
    CLEANED[0] += (len(pts) - len(keep)) > 0 or cut > 0
    return keep[cut:]


CLEANED = [0]


def hist(code):
    for i in range(3):
        try:
            r = requests.get(f"https://api.mfapi.in/mf/{code}", headers=UA, timeout=40)
            LASTERR[0] = f"HTTP {r.status_code}: {r.text[:120]!r}"
            if r.status_code == 200:
                j = r.json()
                data = j.get("data") or []
                pts = []
                for q in data:
                    try: pts.append((dt.datetime.strptime(q["date"], "%d-%m-%Y").date(), float(q["nav"])))
                    except Exception: pass
                pts.sort()
                return clean(pts)
        except Exception as e: LASTERR[0] = repr(e)[:160]
        time.sleep(1.5 * (i + 1))
    return None


def thin(pts):
    """daily for the last 100 days, weekly (last point of the ISO week) up to 2 years, monthly (last point of the month) up to 5 years"""
    if not pts: return pts
    last = pts[-1][0]
    keep, wk, mo = [], {}, {}
    for d, v in pts:
        age = (last - d).days
        if age > 365 * 5 + 10: continue
        if age <= 100: keep.append((d, v))
        elif age <= 730: wk[d.isocalendar()[:2]] = (d, v)
        else: mo[(d.year, d.month)] = (d, v)
    return sorted(mo.values()) + sorted(wk.values()) + keep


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
    if len(fm) < 31: return None
    pk = [x[0] for x in fm]
    fr = [fm[i][1][1] / fm[i - 1][1][1] - 1 for i in range(1, len(fm))]
    rf = RF / 100 / 12
    mean = sum(fr) / len(fr); sd = statistics.stdev(fr)
    o = {"mn": round(mean * 1200, 2), "sd": round(sd * math.sqrt(12) * 100, 2)}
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
    ds = [d for d, _ in p]; vs = [v for _, v in p]; out = {}
    me = mends(p)
    for N in (1, 3, 5):
        vals, days = [], []
        for k, (d, v) in me:
            try: t = d.replace(year=d.year - N)
            except ValueError: t = d.replace(year=d.year - N, day=28)
            i = bisect.bisect_right(ds, t) - 1
            if i < 0 or (t - ds[i]).days > 7: continue
            c = ((v / vs[i]) ** (1 / N) - 1) if N > 1 else (v / vs[i] - 1)
            vals.append(c * 100); days.append((d - EPOCH).days)
        if len(vals) < 12: continue
        sv = sorted(vals); n = len(sv)
        edges = [0, 8, 12, 15, 20]; b = [0] * 6
        for x in vals: b[sum(1 for e in edges if x >= e)] += 1
        o = {"n": n, "min": round(sv[0], 1), "max": round(sv[-1], 1), "med": round(sv[n // 2], 1), "avg": round(sum(vals) / n, 1),
             "pos": round(100 * sum(1 for x in vals if x > 0) / n, 1), "b": [round(100 * x / n, 1) for x in b]}
        if N > 1: o["d"] = days; o["v"] = [round(x, 1) for x in vals]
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


def back(d, months):
    """the same day of the month, `months` earlier (the last day of that month if it has no such day)"""
    y, m = divmod(d.year * 12 + d.month - 1 - months, 12)
    m += 1
    dim = [31, 29 if (y % 4 == 0 and (y % 100 or y % 400 == 0)) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]
    return dt.date(y, m, min(d.day, dim))


PERIODS = (("r1", 1), ("r3", 3), ("r6", 6), ("y1", 12), ("y2", 24), ("y3", 36), ("y4", 48), ("y5", 60))
LONGP = (("r6", 6), ("y1", 12), ("y2", 24), ("y3", 36), ("y4", 48), ("y5", 60))


def ret(nav, v0, months):
    tot = nav / v0
    return round((tot ** (12 / months) - 1) * 100, 2) if months > 12 else round((tot - 1) * 100, 2)


def at_fast(dates, vals, d):
    i = bisect.bisect_right(dates, d) - 1
    return vals[i] if i >= 0 and (d - dates[i]).days <= 10 else None


def bases(pts):
    """starting NAVs (6M, 1Y, 2Y, 3Y, 4Y, 5Y) for the NAV dates of the next 10 days, so the daily run can refresh every period"""
    dates = [x for x, _ in pts]; vals = [v for _, v in pts]
    last = dates[-1]
    out = []
    for off in range(10):
        D = last + dt.timedelta(days=off)
        out.append([at_fast(dates, vals, back(D, mo)) for _, mo in LONGP])
    return [last.isoformat(), out]


def stats(pts):
    if len(pts) < 5: return {}
    last, nav = pts[-1]
    o = {}
    for k, mo in PERIODS:
        v0 = at(pts, back(last, mo))
        if v0 and v0 > 0:
            o[k] = ret(nav, v0, mo)
    v7 = at(pts, last - dt.timedelta(days=7))
    if v7 and v7 > 0: o["w1"] = round((nav / v7 - 1) * 100, 2)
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


def rank_all(index):
    # category medians and rank for 1y, 3y and 5y (within the same plan)
    by = {}
    for r in index: by.setdefault((r["k"], r["p"]), []).append(r)
    for L in by.values():
        for key in ("y1", "y3", "y5"):
            v = sorted(r[key] for r in L if r.get(key) is not None)
            if not v: continue
            med = v[len(v) // 2]
            for r in L:
                if r.get(key) is not None:
                    r[key + "r"] = 1 + sum(1 for q in v if q > r[key]); r[key + "n"] = len(v); r[key + "m"] = med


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
        n = 0; full = 0; stale = 0
        try: BZ = json.load(open(f"{OUT}/bz.json")).get("z", {})
        except Exception: BZ = {}; LOG.append("bz.json missing: run mode full once, long returns stay as of the last full run")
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
            for k in ("r1", "r3", "w1"):
                if k in st: r[k] = st[k]
            z = BZ.get(r["c"]); nd = h[-1][0]
            if z and 0 <= (nd - dt.date.fromisoformat(z[0])).days < 10:
                for (k, mo), b0 in zip(LONGP, z[1][(nd - dt.date.fromisoformat(z[0])).days]):
                    if b0 and b0 > 0: r[k] = ret(h[-1][1], b0, mo)
                r["rd"] = nd.isoformat(); full += 1
            else:
                stale += 1
            yb = r.get("yb")
            if yb and int(yb[0][:4]) == h[-1][0].year - 1 and yb[1] > 0:
                r["ytd"] = round((h[-1][1] / yb[1] - 1) * 100, 2)
            else:
                r.pop("yb", None); r.pop("ytd", None)
            n += 1
        rank_all(idx["rows"])
        idx["at"] = NOW
        json.dump(idx, open(f"{OUT}/index.json", "w"), separators=(",", ":"))
        LOG.append(f"daily update: NAV and 1-day change for {n} schemes; every return period for {full}; {stale} schemes left as of the last full run (no saved starting NAV for today)")
        return
    probe = hist(rows[0]["c"]) if rows else None
    LOG.append(f"mfapi probe (scheme {rows[0]['c']}): {len(probe) if probe else 'FAILED, ' + LASTERR[0]} points")
    if not probe: raise SystemExit("mfapi.in is not reachable, see log")

    def job(x):
        p = hist(x["c"]); time.sleep(0.2)
        return x, p
    cats, index, done, skipped = {}, [], 0, 0
    BZ = {}
    RISK = {}; load_bm(); os.makedirs(f"{OUT}/roll", exist_ok=True); nroll = 0
    with ThreadPoolExecutor(max_workers=4) as ex:
        for x, p in ex.map(job, rows):
            done += 1
            if done % 250 == 0: print(f"{done}/{len(rows)}", flush=True)
            try:
                p = [(d, v) for d, v in (p or []) if v and v > 0]
                if len(p) < 10: skipped += 1; continue
                st = stats(p); small = thin(p)
                prev = p[-2][1] if len(p) > 1 else None
                row = {"c": x["c"], "n": x["n"], "a": x["a"], "k": x["k"], "p": x["p"], "nav": p[-1][1], "d": p[-1][0].isoformat(), "i": x["isin"], "inc": p[0][0].isoformat(),
                       "d1": round((p[-1][1] / prev - 1) * 100, 2) if prev else None, **st}
                row["rd"] = row["d"]
                try: BZ[x["c"]] = bases(p)
                except Exception as e: LOG.append(f"bases {x['c']}: {e!r}"[:140])
                index.append(row)
                try:
                    bmn = bm_for(x["k"], x["n"]); rs = risk_stats(p, BMK.get(bmn))
                    if rs:
                        if bmn and "be" in rs: rs["bm"] = BML[bmn]
                        RISK[x["c"]] = rs
                    if x["p"] == "D":
                        ro = rolling(p)
                        if ro: json.dump(ro, open(f"{OUT}/roll/{x['c']}.json", "w"), separators=(",", ":")); nroll += 1
                except Exception as e:
                    LOG.append(f"risk/rolling {x['c']}: {e!r}"[:140])
                cats.setdefault(x["k"], []).append({"c": x["c"], **enc(small)})
            except Exception as e:
                skipped += 1; LOG.append(f"skipped {x['c']}: {e!r}"[:140])
    LOG.append(f"NAV history cleaned (bad point removed or cut at a jump): {CLEANED[0]} schemes")
    LOG.append(f"full: history for {len(index)} of {len(rows)} schemes ({skipped} skipped)")
    rank_all(index)
    clist = []
    for i, (k, L) in enumerate(sorted(cats.items())):
        f = f"c_{i}"
        json.dump({"k": k, "s": L}, open(f"{OUT}/{f}.json", "w"), separators=(",", ":"))
        clist.append({"k": k, "f": f, "n": len(L)})
    keep = {c["f"] for c in clist}
    for fn in os.listdir(OUT):
        if re.match(r"c_\d+\.json$", fn) and fn[:-5] not in keep: os.remove(f"{OUT}/{fn}")
    json.dump({"at": NOW, "n": len(index), "cats": clist, "rows": index}, open(f"{OUT}/index.json", "w"), separators=(",", ":"))
    json.dump({"at": NOW, "z": BZ}, open(f"{OUT}/bz.json", "w"), separators=(",", ":"))
    LOG.append(f"starting NAVs for the daily refresh saved for {len(BZ)} schemes ({os.path.getsize(f'{OUT}/bz.json') // 1000} KB)")
    BMS = {}
    for key, bpts in BMK.items():
        try:
            bs = risk_stats(bpts, None)
            if bs: BMS[BML[key]] = bs
        except Exception as e: LOG.append(f"benchmark stats {key}: {e!r}"[:120])
    json.dump({"at": NOW, "rf": RF, "rows": RISK, "bms": BMS}, open(f"{OUT}/risk.json", "w"), separators=(",", ":"))
    LOG.append(f"risk ratios: {len(RISK)} schemes ({sum(1 for v in RISK.values() if 'be' in v)} with beta and alpha); rolling returns: {nroll} direct-plan files")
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
