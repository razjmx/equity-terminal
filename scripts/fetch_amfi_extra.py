"""Expense ratio (TER), fund size (AUM) and tracking error from AMFI's own site. Writes data/mf/extra.json and data/mf/extra_log.txt.
TER and tracking error are keyed by a normalised scheme name, fund size by AMFI scheme code. Requests are spaced out because AMFI rate-limits (HTTP 429)."""
import os, re, json, time, requests, datetime as dt, calendar
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "Accept": "application/json,*/*"}
B = "https://www.amfiindia.com"
LOG = [f"{dt.datetime.utcnow():%Y-%m-%d %H:%M} UTC"]
S = requests.Session(); S.headers.update(UA)
OUT = {"at": LOG[0], "ter": {}, "te": {}, "aumc": {}}

def norm(n):
    n = re.sub(r"\s*\([^()]*\bsegregated\b[^()]*\)", "", n or "", flags=re.I)       # AMFI's note on side-pockets is not part of the name
    return re.sub(r"[^a-z0-9]", "", n.lower())
def num(v):
    try: return round(float(v), 4)
    except Exception: return None

def get(path, params=None, quiet=False):
    """GET with a pause before every call and a back-off when AMFI answers 429."""
    for wait in (0.7, 8, 25, 60):
        time.sleep(wait)
        try:
            r = S.get(B + path, params=params, timeout=90)
            if r.status_code == 200: return r.json()
            if r.status_code == 429: continue
            if not quiet: LOG.append(f"{path} {params}: HTTP {r.status_code} {r.text[:140]!r}")
            return None
        except Exception as e:
            if not quiet: LOG.append(f"{path}: {e!r}"[:160])
    LOG.append(f"{path} {params}: gave up after rate limits")
    return None

# 1. expense ratio, every page, Regular and Direct on one row
rows, page = [], 1
while page < 80:
    j = get("/api/populate-te-rdata-revised", {"MF_ID": "All", "strCat": "-1", "strType": "-1", "page": page, "pageSize": 100})
    d = (j or {}).get("data") or []
    if not d: break
    rows += d
    pc = ((j or {}).get("meta") or {}).get("pageCount")
    if pc and page >= int(pc): break
    page += 1
# the "All" list can leave out whole fund houses (HDFC, ICICI, Kotak, Nippon and DSP on 3 Dec 2026): ask for each missing house by its number
seen = {str(x.get("MF_ID")) for x in rows if x.get("MF_ID") is not None}
if rows and seen:
    added, blocked = [], 0
    for mid in range(1, 91):
        if str(mid) in seen: continue
        for pg in range(1, 15):
            j = get("/api/populate-te-rdata-revised", {"MF_ID": mid, "strCat": "-1", "strType": "-1", "page": pg, "pageSize": 100}, quiet=True)
            if j is None: blocked += 1
            d = [dict(x, MF_ID=x.get("MF_ID") or mid) for x in ((j or {}).get("data") or [])]
            rows += d
            if d and pg == 1: added.append(mid)
            if len(d) < 100: break
        if blocked >= 3: LOG.append("house by house: stopped after 3 refused calls"); break
    LOG.append(f"house by house: {len(added)} more fund houses found {added}")
for x in rows:
    k = norm(x.get("Scheme_Name"))
    if k and k not in OUT["ter"]:
        OUT["ter"][k] = {"n": x.get("Scheme_Name"), "k": x.get("SchemeCat_Desc"), "R": num(x.get("R_TER")), "D": num(x.get("D_TER")), "m": x.get("Month")}
LOG.append(f"TER: {len(rows)} rows, {len(OUT['ter'])} distinct schemes; month {rows[0].get('Month') if rows else ''}")
mf_ids = sorted({x.get("MF_ID") for x in rows if x.get("MF_ID") is not None})
idx_ids = sorted({x.get("MF_ID") for x in rows if x.get("MF_ID") is not None and re.search(r"index|etf|nifty|sensex", x.get("Scheme_Name") or "", re.I)})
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
        ex = [c for c in grp.get(norm("HDFC Defence Fund"), [])]
        LOG.append(f"AUM scheme totals: {len(grp)} scheme groups; HDFC Defence codes {ex[:8]} -> " + str([(c, OUT.get('aumc_plan', {}).get(c), OUT['aumc'].get(c)) for c in ex[:8]]))
    except Exception as e:
        LOG.append(f"AUM grouping failed: {e!r}"[:300])
except Exception as e:
    LOG.append(f"AUM failed: {e!r}"[:300])
LOG.append(f"AUM: {len(OUT['aumc'])} schemes (average AUM, Rs lakh, period {OUT.get('aum_period')})")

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
            if k: OUT["te"][k] = {"b": x.get("Benchmark"), "R": num(x.get("RegularPercent")), "D": num(x.get("DirectPercent")), "t": use}
LOG.append(f"tracking error: {len(OUT['te'])} schemes" + (f" as of {use}" if use else " (no month-end returned data)"))
j = get("/api/tracking-difference", {"MF_ID": (idx_ids or [0])[0], "date": (use or dates[0]).title()}, quiet=True)
LOG.append(f"tracking difference probe: {json.dumps(j)[:300]}")

# 4. never replace good figures with a failed download: a part that comes back much smaller than last time keeps last time's figures
try: OLD = json.load(open("data/mf/extra.json"))
except Exception: OLD = {}
oldter = {k: v for k, v in (OLD.get("ter") or {}).items() if not v.get("s")}
if len(OUT["ter"]) < 0.6 * len(oldter): LOG.append(f"expense ratios: only {len(OUT['ter'])} came back, kept the earlier {len(oldter)}"); OUT["ter"] = oldter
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

json.dump(OUT, open("data/mf/extra.json", "w"), separators=(",", ":"))
open("data/mf/extra_log.txt", "w").write("\n".join(LOG) + "\n")
print("\n".join(LOG)[:3500])
