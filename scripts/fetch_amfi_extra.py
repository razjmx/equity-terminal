"""Expense ratio (TER), fund size (AUM) and tracking error from AMFI's own site. Writes data/mf/extra.json and data/mf/extra_log.txt.
TER and tracking error are keyed by a normalised scheme name, fund size by AMFI scheme code. Requests are spaced out because AMFI rate-limits (HTTP 429).
AMFI's expense ratio list has one row per scheme for EVERY DAY of the current month, 100 rows a page at most: about 460 pages by the third week. The script reads
them for TER_MIN minutes. If it cannot finish, it saves what it has, keeps last time's figure for the rest, and the next run goes on from the page it stopped at."""
import os, re, json, time, requests, datetime as dt, calendar
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "Accept": "application/json,*/*"}
B = "https://www.amfiindia.com"
LOG = [f"{dt.datetime.utcnow():%Y-%m-%d %H:%M} UTC"]
S = requests.Session(); S.headers.update(UA)
T0 = time.time(); TER_MIN = float(os.environ.get("TER_MIN", "28")); ALL_MIN = TER_MIN + 10       # the workflow is stopped at 45 minutes
mins = lambda: (time.time() - T0) / 60
CALLS = [0]
HIST_YEARS = 5         # financial years of fund size read back, besides the current one
try: OLD = json.load(open("data/mf/extra.json"))
except Exception: OLD = {}
OUT = {"at": LOG[0], "ter": {}, "te": {}, "aumc": {}}

def norm(n):
    n = re.sub(r"\s*\([^()]*\bsegregated\b[^()]*\)", "", n or "", flags=re.I)       # AMFI's note on side-pockets is not part of the name
    return re.sub(r"[^a-z0-9]", "", n.lower())
def num(v):
    try: return round(float(v), 4)
    except Exception: return None

def get(path, params=None, quiet=False):
    """GET with a pause before every call and a back-off when AMFI answers 429."""
    for wait in (0.5, 8, 25, 60):
        if mins() > ALL_MIN: return None
        time.sleep(wait); CALLS[0] += 1
        try:
            r = S.get(B + path, params=params, timeout=40)
            if r.status_code == 200: return r.json()
            if r.status_code == 429: continue
            if not quiet: LOG.append(f"{path} {params}: HTTP {r.status_code} {r.text[:140]!r}")
            return None
        except Exception as e:
            if not quiet: LOG.append(f"{path}: {e!r}"[:160])
    LOG.append(f"{path} {params}: gave up after rate limits")
    return None

# 1. expense ratio, Regular and Direct on one row. Pages are read from where the last run stopped; the newest day of each scheme counts
start = int(OLD.get("ter_page") or 1); total = None; page = start; done = 0; failed = 0; rows = {}; houses = set(); idx = set(OLD.get("idx") or [])
while True:
    if mins() > TER_MIN: break
    j = get("/api/populate-te-rdata-revised", {"MF_ID": "All", "strCat": "-1", "strType": "-1", "page": page, "pageSize": 100}, quiet=failed > 2)
    d = (j or {}).get("data") or []
    pc = int(((j or {}).get("meta") or {}).get("pageCount") or 0)
    if pc: total = pc
    if pc and page > pc: page = start = 1; continue          # a new month has fewer pages than the one we stopped at
    if not d:                                                 # refused or empty: go on with the next page, last time's figures stay for this one
        failed += 1; page += 1
        if failed >= 6 or not total and failed >= 3: break
        continue
    for x in d:
        k = norm(x.get("Scheme_Name")); day = str(x.get("TER_Date") or x.get("Month") or "")[:10]
        if not k: continue
        if x.get("MF_ID") is not None:
            houses.add(x["MF_ID"])
            if re.search(r"index|etf|nifty|sensex", x["Scheme_Name"], re.I): idx.add(x["MF_ID"])
        if num(x.get("R_TER")) is None and num(x.get("D_TER")) is None: continue
        if k not in rows or day >= rows[k]["m"]:
            rows[k] = {"n": x["Scheme_Name"], "k": x.get("SchemeCat_Desc"), "R": num(x.get("R_TER")), "D": num(x.get("D_TER")), "m": day}
    done += 1; page += 1
    if total and done + failed >= total: break
    if total and page > total: page = 1
full = bool(total) and done + failed >= total
OUT["ter_page"] = 1 if full else page if rows else start; OUT["idx"] = sorted(idx, key=str)
cutoff = (dt.date.today() - dt.timedelta(days=150)).isoformat()
kept = {k: v for k, v in (OLD.get("ter") or {}).items() if not v.get("s") and k not in rows and str(v.get("m") or OLD.get("at") or "")[:10] >= cutoff}
for v in kept.values(): v["m"] = str(v.get("m") or OLD.get("at") or "")[:10]
OUT["ter"] = {**kept, **rows}
LOG.append(f"TER: {done} of {total} pages from page {start}, {len(rows)} schemes read, {len(kept)} kept from earlier; " + ("complete" if full else f"next run goes on at page {OUT['ter_page']}") + f"; {mins():.1f} min, {CALLS[0]} calls, {failed} failed")
mf_ids = sorted(houses, key=str); idx_ids = OUT["idx"]
LOG.append(f"fund houses: {len(mf_ids)}; with index/ETF schemes: {len(idx_ids)}")

# 2. fund size: latest period of the newest financial year, scheme-wise by category (keyed by AMFI scheme code)
try:
    fy = get("/api/average-aum-fundwise")
    fyid = fy["data"][0]["id"]
    per = get("/api/average-aum-schemewise", {"fyId": fyid, "strType": "Categorywise", "MF_ID": 0})
    periods = ((per or {}).get("data") or {}).get("periods") or []
    LOG.append(f"AUM periods: {json.dumps(periods[:3])[:200]}")
    MN = {m: i for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"])}
    def pkey(p):
        t = (p.get("period") or "").lower()
        yrs = [int(v) for v in re.findall(r"20\d\d", t)]
        ms = [MN[v[:3]] for v in re.findall(r"[a-z]{3,}", t) if v[:3] in MN]
        return (max(yrs) if yrs else 0, max(ms) if ms else 0, p.get("id") or 0)
    LOG.append("AUM period names: " + "; ".join(str(p.get("period")) for p in periods))
    best = None
    for p in sorted(periods, key=pkey, reverse=True)[:3]:
        j = get("/api/average-aum-schemewise", {"strType": "Categorywise", "fyId": fyid, "periodId": p.get("id"), "MF_ID": 0})
        d = (j or {}).get("data") or []
        got = {}
        for grp in d:
            for sc in grp.get("schemes") or []:
                a = sc.get("AverageAumForTheMonth") or {}
                if not got and a: LOG.append(f"AUM sample row: {json.dumps(sc)[:400]}")
                v = sum((num(a.get(k)) or 0) for k in a)
                if sc.get("AMFI_Code") is not None and v: got[str(sc["AMFI_Code"])] = round(v, 2)
        LOG.append(f"AUM period {p.get('period')}: {len(d)} category rows, {len(got)} schemes")
        if got: best = (p, got); break
    if best:
        OUT["aum_period"] = best[0].get("period"); OUT["aumc"] = best[1]
    # AMFI reports fund size per scheme code, i.e. per plan and option. Real fund size is the total of all plans and options of
    # one scheme, so sum the codes that share a core scheme name (from NAVAll) and give every code the scheme total.
    try:
        r = S.get("https://www.amfiindia.com/spages/NAVAll.txt", timeout=90)
        STOP = r"(?:direct|regular|growth|idcw|income|dividend|bonus|weekly|monthly|quarterly|daily|annual|half|payout|reinvest\w*|retail|institutional|option|plan)"
        def core(n):
            n = re.split(r"\s*[-\u2013]\s*(?=" + STOP + r"\b)", n, 1, flags=re.I)[0]
            while True:
                m = re.sub(r"[\s(-]*\b" + STOP + r"\b[\s)]*$", "", n, flags=re.I)
                if m == n: break
                n = m
            return norm(n)
        grp = {}
        for ln in r.text.splitlines():
            p = ln.split(";")
            if len(p) >= 6 and p[0].strip().isdigit(): grp.setdefault(core(p[3]), []).append(p[0].strip())
        tot = {}
        for k, codes in grp.items():
            t = sum(OUT["aumc"].get(c, 0) for c in codes)
            if t:
                for c in codes: tot[c] = round(t, 2)
        if tot:
            OUT["aumc_plan"] = OUT["aumc"]; OUT["aumc"] = {**OUT["aumc"], **tot}
        ALLCODES = {c: codes for codes in grp.values() for c in codes}
        ex = [c for c in grp.get(norm("HDFC Defence Fund"), [])]
        LOG.append(f"AUM scheme totals: {len(grp)} scheme groups; HDFC Defence codes {ex[:8]} -> " + str([(c, OUT.get('aumc_plan', {}).get(c), OUT['aumc'].get(c)) for c in ex[:8]]))
    except Exception as e:
        LOG.append(f"AUM grouping failed: {e!r}"[:300])
except Exception as e:
    LOG.append(f"AUM failed: {e!r}"[:300])
LOG.append(f"AUM: {len(OUT['aumc'])} schemes (average AUM, Rs lakh, period {OUT.get('aum_period')})")

# 2b. fund size of earlier quarters, for the size and flow history (data/mf/aum_q.json). Each quarter is read once; the newest is read again every run.
#     A quarter that cannot be read is left for the next run. Sizes are totals of all plans and options, keyed by the direct growth plan.
try:
    try: HQ = json.load(open("data/mf/aum_q.json"))
    except Exception: HQ = {"q": [], "rows": {}}
    have = {q: {c: v[i] for c, v in HQ["rows"].items() if v[i] is not None} for i, q in enumerate(HQ["q"])}
    direct = [r["c"] for r in json.load(open("data/mf/index.json"))["rows"] if r.get("p") == "D" and not r.get("x")]
    MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
    def qend(p):
        t = (p.get("period") or "").lower(); m = [MON.index(v[:3]) + 1 for v in re.findall(r"[a-z]{3,}", t) if v[:3] in MON]; y = re.findall(r"20\d\d", t)
        return f"{y[-1]}-{m[-1]:02d}" if len(m) == 2 and y else None
    newest = None; read = []
    for f in (fy or {}).get("data", [])[:HIST_YEARS + 1]:
        if mins() > ALL_MIN - 1.5: break
        pr = get("/api/average-aum-schemewise", {"fyId": f["id"], "strType": "Categorywise", "MF_ID": 0}, quiet=True)
        for p in sorted(((pr or {}).get("data") or {}).get("periods") or [], key=lambda p: qend(p) or "", reverse=True):
            q = qend(p)
            if not q or (q in have and newest): continue
            if mins() > ALL_MIN - 1.5: break
            newest = newest or q
            j = get("/api/average-aum-schemewise", {"strType": "Categorywise", "fyId": f["id"], "periodId": p["id"], "MF_ID": 0}, quiet=True)
            V = {}
            for g in (j or {}).get("data") or []:
                for sc in g.get("schemes") or []:
                    a = sc.get("AverageAumForTheMonth") or {}; v = sum((num(a.get(k)) or 0) for k in a)
                    if sc.get("AMFI_Code") is not None and v: V[str(sc["AMFI_Code"])] = v
            if len(V) < 1000: LOG.append(f"size history {q}: only {len(V)} schemes, not used"); continue
            T = {}
            for c in direct:
                t = sum(V.get(z, 0) for z in ALLCODES.get(c, [c]))
                if t: T[c] = round(t, 1)
            have[q] = T; read.append(f"{q} {len(T)}")
    qs = sorted(have)
    if qs and read: json.dump({"at": LOG[0], "unit": "Rs lakh, average of the quarter ending in this month, all plans", "q": qs, "rows": {c: [have[q].get(c) for q in qs] for c in sorted({c for q in qs for c in have[q]})}}, open("data/mf/aum_q.json", "w"), separators=(",", ":"))
    LOG.append(f"size history: {len(qs)} quarters saved ({qs[0] if qs else '-'} to {qs[-1] if qs else '-'}); read now: {', '.join(read) or 'none'}; {mins():.1f} min")
except Exception as e:
    LOG.append(f"size history failed: {e!r}"[:300])

# 3. tracking error: find a month-end that has data for a few index fund houses, then read every index/ETF fund house
today = dt.date.today(); y, m = today.year, today.month
dates = []
for _ in range(7):
    m -= 1
    if m == 0: y, m = y - 1, 12
    dates.append(f"{calendar.monthrange(y, m)[1]:02d}-{calendar.month_abbr[m].lower()}-{y}")
use = None
for ds in dates:
    for mid in idx_ids[:4]:
        j = get("/api/tracking-error-data", {"MF_ID": mid, "strdt": ds}, quiet=True)
        d = (j or {}).get("data") or []
        LOG.append(f"tracking error probe {ds} MF_ID={mid}: {len(d)} rows" + (f"; first {json.dumps(d[0])[:240]}" if d else ""))
        if d: use = ds; break
    if use: break
if use:
    for mid in idx_ids:
        j = get("/api/tracking-error-data", {"MF_ID": mid, "strdt": use}, quiet=True)
        for x in (j or {}).get("data") or []:
            k = norm(x.get("Scheme_Name"))
            if k and num(x.get("RegularPercent")) is None and num(x.get("DirectPercent")) is None: continue
            if k: OUT["te"][k] = {"b": x.get("Benchmark"), "R": num(x.get("RegularPercent")), "D": num(x.get("DirectPercent")), "t": use}
LOG.append(f"tracking error: {len(OUT['te'])} schemes" + (f" as of {use}" if use else " (no month-end returned data)"))
j = get("/api/tracking-difference", {"MF_ID": (idx_ids or [0])[0], "date": (use or dates[0]).title()}, quiet=True)
LOG.append(f"tracking difference probe: {json.dumps(j)[:300]}")

# 4. never replace good figures with a failed download: a part that comes back much smaller than last time keeps last time's figures
if len(OUT["te"]) < 0.6 * len(OLD.get("te") or {}): LOG.append("tracking error: kept the earlier figures"); OUT["te"] = OLD["te"]
if len(OUT["aumc"]) < 0.6 * len(OLD.get("aumc") or {}) or (OLD.get("aumc_plan") and not OUT.get("aumc_plan")):
    LOG.append("fund size: kept the earlier figures")
    for k in ("aumc", "aumc_plan", "aum_period"):
        if k in OLD: OUT[k] = OLD[k]

# 5. funds AMFI has no expense ratio for: the direct plan's ratio from the fund page we already saved (data/mf/g). Marked s="g" with its date.
try:
    filled = 0
    for r in json.load(open("data/mf/index.json"))["rows"]:
        k = norm(r["n"])
        if r.get("p") != "D" or r.get("x") or (OUT["ter"].get(k) or {}).get("D") is not None: continue
        p = f"data/mf/g/{r['c']}.json"
        if not os.path.exists(p): continue
        g = json.load(open(p)); v = num((g.get("m") or {}).get("expense_ratio"))
        if v is None or not 0 <= v <= 4: continue
        OUT["ter"][k] = {**(OUT["ter"].get(k) or {"n": r["n"], "k": r["k"], "R": None}), "D": v, "s": "g", "at": g.get("at")}; filled += 1
    LOG.append(f"expense ratio filled from saved fund pages: {filled} direct plans")
except Exception as e:
    LOG.append(f"expense ratio fill failed: {e!r}"[:300])

LOG.append(f"finished in {mins():.1f} minutes, {CALLS[0]} calls")
json.dump(OUT, open("data/mf/extra.json", "w"), separators=(",", ":"))
open("data/mf/extra_log.txt", "w").write("\n".join(LOG) + "\n")
print("\n".join(LOG)[:3500])
