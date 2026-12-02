"""Expense ratio (TER), tracking error and fund size (AUM) from AMFI's own site. Writes data/mf/extra.json and data/mf/extra_log.txt.
Rows are keyed by a normalised scheme name; the site matches them to funds and ETFs by name."""
import re, json, requests, datetime as dt, calendar
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "Accept": "application/json,*/*"}
B = "https://www.amfiindia.com"
LOG = [f"{dt.datetime.utcnow():%Y-%m-%d %H:%M} UTC"]
S = requests.Session(); S.headers.update(UA)
OUT = {"at": LOG[0], "ter": {}, "te": {}, "aumc": {}}

def norm(n): return re.sub(r"[^a-z0-9]", "", (n or "").lower())
def num(v):
    try: return round(float(v), 4)
    except Exception: return None
def get(path, params=None, tries=3):
    for i in range(tries):
        try:
            r = S.get(B + path, params=params, timeout=90)
            if r.status_code == 200: return r.json()
            LOG.append(f"{path} {params}: HTTP {r.status_code} {r.text[:120]!r}")
            if r.status_code < 500: return None
        except Exception as e: LOG.append(f"{path}: {e!r}"[:160])
    return None

# 1. expense ratio: every page, both plans on one row
rows, page = [], 1
while page < 80:
    j = get("/api/populate-te-rdata-revised", {"MF_ID": "All", "strCat": "-1", "strType": "-1", "page": page, "pageSize": 100})
    d = (j or {}).get("data") or []
    if not d: break
    rows += d
    meta = (j or {}).get("meta") or {}
    if page == 1: LOG.append(f"TER page 1: {len(d)} rows, meta {json.dumps(meta)[:200]}")
    tp = meta.get("pageCount") or meta.get("totalPages")
    if (tp and page >= int(tp)) or len(d) < 1: break
    page += 1
seen = set()
for x in rows:
    k = norm(x.get("Scheme_Name"))
    if not k or k in seen: continue
    seen.add(k)
    OUT["ter"][k] = {"n": x.get("Scheme_Name"), "k": x.get("SchemeCat_Desc"), "R": num(x.get("R_TER")), "D": num(x.get("D_TER")), "m": x.get("Month")}
LOG.append(f"TER: {len(rows)} rows, {len(OUT['ter'])} distinct schemes; month {rows[0].get('Month') if rows else ''}")

# 2. tracking error (index funds and ETFs): try recent month-ends and other ids until a date has data
today = dt.date.today(); y, m = today.year, today.month
found = False
for _ in range(14):
    m -= 1
    if m == 0: y, m = y - 1, 12
    s_ = f"{calendar.monthrange(y, m)[1]:02d}-{calendar.month_abbr[m].lower()}-{y}"
    for mid in ("All", "0", "-1"):
        j = get("/api/tracking-error-data", {"MF_ID": mid, "strdt": s_})
        d = (j or {}).get("data") or []
        LOG.append(f"tracking error {s_} MF_ID={mid}: {len(d)} rows" + (f"; first {json.dumps(d[0])[:300]}" if d else (f"; reply {json.dumps(j)[:160]}" if j is not None else "")))
        if d:
            for x in d:
                k = norm(x.get("Scheme_Name"))
                if k: OUT["te"][k] = {"b": x.get("Benchmark"), "R": num(x.get("RegularPercent")), "D": num(x.get("DirectPercent")), "t": s_}
            found = True; break
    if found or _ >= 5 and not found and False: break
    if _ == 3: pass
j = get("/api/tracking-difference", {"MF_ID": "All", "date": dt.date.today().replace(day=1).isoformat()})
LOG.append(f"tracking difference probe: {json.dumps(j)[:400]}")

# 3. fund size: latest period of the newest financial year, scheme-wise by category
fy = get("/api/average-aum-fundwise")
LOG.append(f"AUM years: {json.dumps(fy)[:300]}")
try:
    fyid = fy["data"][0]["id"]
    per = get("/api/average-aum-schemewise", {"fyId": fyid, "strType": "Categorywise", "MF_ID": 0})
    LOG.append(f"AUM periods reply: {json.dumps(per)[:500]}")
    periods = ((per or {}).get("data") or {}).get("periods") or []
    LOG.append(f"AUM periods: {json.dumps(periods[:3])[:300]} ... {len(periods)}")
    for p in periods[:2]:
        pid = p.get("id")
        j = get("/api/average-aum-schemewise", {"strType": "Categorywise", "fyId": fyid, "periodId": pid, "MF_ID": 0})
        d = (j or {}).get("data") or []
        LOG.append(f"AUM period {p}: {len(d)} rows" + (f"; first {json.dumps(d[0])[:600]}" if d else f"; reply {json.dumps(j)[:300]}"))
        if d:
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
json.dump(OUT, open("data/mf/extra.json", "w"), separators=(",", ":"))
open("data/mf/extra_log.txt", "w").write("\n".join(LOG) + "\n")
print("\n".join(LOG)[:3500])
