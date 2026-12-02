"""Round 2: learn the exact parameters of AMFI's TER, scheme-wise AUM and tracking-error endpoints. Writes data/amfi_probe_log2.txt only."""
import re, json, requests, datetime as dt
H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "Accept": "application/json,text/html,*/*"}
B = "https://www.amfiindia.com"
log = [f"{dt.datetime.utcnow():%Y-%m-%d %H:%M} UTC"]
s = requests.Session(); s.headers.update(H)
mm = (dt.date.today().replace(day=1) - dt.timedelta(days=1)).strftime("%m-%Y")

def ctx(url, pats, w=450):
    try: t = s.get(url, timeout=40).text
    except Exception as e: log.append(f"{url[-60:]}: {e!r}"); return
    for p in pats:
        for m in list(re.finditer(re.escape(p), t))[:3]:
            log.append(f"[{p}] ...{t[max(0,m.start()-w):m.end()+w]}...".replace("\n", " "))

# 1. page scripts: how they call each endpoint
bundles = set()
for pg in ("/aum-data/average-aum", "/otherdata/tracking-error", "/ter-of-mf-schemes"):
    t = s.get(B + pg, timeout=40).text
    for m in re.findall(r'src="(/_next/static/chunks/app/[^"]+\.js)"', t): bundles.add(m)
for b in sorted(bundles):
    ctx(B + b, ["average-aum-schemewise", "tracking-error", "populate-te-rdata"])

# 2. TER: full first record, row count, and what parameters change
r = s.get(B + "/api/populate-te-rdata-revised", params={"MF_ID": "All", "Year_Id": "2026-2027", "Month": mm, "strCat": "-1", "strType": "-1"}, timeout=60)
j = r.json(); d = j.get("data", [])
log.append(f"TER default params: {len(d)} rows; other keys {[k for k in j if k!='data']}; first row: {json.dumps(d[0]) if d else ''}")
for p in ({"MF_ID": "All"}, {"MF_ID": "All", "Month": "11-2026"}, {"MF_ID": "All", "Year_Id": "2026-2027", "Month": "11-2026", "strCat": "Equity Scheme"}, {}):
    try:
        rr = s.get(B + "/api/populate-te-rdata-revised", params=p, timeout=60); jj = rr.json()
        log.append(f"TER {p}: HTTP {rr.status_code}, rows {len(jj.get('data', []))}")
    except Exception as e: log.append(f"TER {p}: {e!r}"[:200])

# 3. scheme-wise AUM
for p in ({"strType": "Fwise"}, {"strType": "SchemeWise"}, {"strType": "schemewise", "fyId": "2026-2027"}, {"strType": "1", "fyId": "2026-2027"}, {"fyId": "2026-2027", "strType": "Average"}):
    try:
        rr = s.get(B + "/api/average-aum-schemewise", params=p, timeout=60)
        log.append(f"AUM schemewise {p}: HTTP {rr.status_code}, {len(rr.content)} bytes: {rr.text[:350]}")
    except Exception as e: log.append(f"AUM {p}: {e!r}"[:200])
try:
    rr = s.get(B + "/api/average-aum-fundwise", timeout=60); log.append(f"AUM fundwise: HTTP {rr.status_code}: {rr.text[:300]}")
except Exception as e: log.append(f"AUM fundwise: {e!r}")

# 4. tracking error
d0 = dt.date.today().replace(day=1) - dt.timedelta(days=1)
for p in ({"Date": d0.strftime("%d-%m-%Y")}, {"Date": d0.isoformat()}, {"Date": d0.strftime("%d-%b-%Y")}, {"Date": d0.isoformat(), "MF_ID": "All"}, {"date": d0.isoformat()}):
    try:
        rr = s.get(B + "/api/tracking-error-data", params=p, timeout=60)
        log.append(f"TrackErr {p}: HTTP {rr.status_code}, {len(rr.content)} bytes: {rr.text[:350]}")
    except Exception as e: log.append(f"TrackErr {p}: {e!r}"[:200])
open("data/amfi_probe_log2.txt", "w").write("\n".join(log) + "\n")
print("\n".join(log)[:2500])
