"""Expense ratio (TER), fund size (AUM) and tracking error from AMFI's own site. Writes data/mf/extra.json and data/mf/extra_log.txt.
TER and tracking error are keyed by a normalised scheme name, fund size by AMFI scheme code. Requests are spaced out because AMFI rate-limits (HTTP 429)."""
import re, json, time, requests, datetime as dt, calendar
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "Accept": "application/json,*/*"}
B = "https://www.amfiindia.com"
LOG = [f"{dt.datetime.utcnow():%Y-%m-%d %H:%M} UTC"]
S = requests.Session(); S.headers.update(UA)
OUT = {"at": LOG[0], "ter": {}, "te": {}, "aumc": {}}

def norm(n): return re.sub(r"[^a-z0-9]", "", (n or "").lower())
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
    for p in periods[:2]:
        j = get("/api/average-aum-schemewise", {"strType": "Categorywise", "fyId": fyid, "periodId": p.get("id"), "MF_ID": 0})
        d = (j or {}).get("data") or []
        LOG.append(f"AUM period {p.get('period')}: {len(d)} category rows")
        for grp in d:
            for sc in grp.get("schemes") or []:
                a = sc.get("AverageAumForTheMonth") or {}
                v = sum((num(a.get(k)) or 0) for k in a)
                if sc.get("AMFI_Code") is not None and v: OUT["aumc"][str(sc["AMFI_Code"])] = round(v, 2)
        OUT["aum_period"] = p.get("period")
        if OUT["aumc"]: break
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

json.dump(OUT, open("data/mf/extra.json", "w"), separators=(",", ":"))
open("data/mf/extra_log.txt", "w").write("\n".join(LOG) + "\n")
print("\n".join(LOG)[:3500])
