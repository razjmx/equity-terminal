"""Can GitHub's servers read AMFI's expense ratio (TER), average AUM and tracking-error pages? Writes data/amfi_probe_log.txt only."""
import re, requests, datetime as dt
H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
     "Accept": "text/html,application/json,*/*", "Accept-Language": "en-US,en;q=0.9"}
log = [f"{dt.datetime.utcnow():%Y-%m-%d %H:%M} UTC"]
s = requests.Session(); s.headers.update(H)
now = dt.date.today(); prev = (now.replace(day=1) - dt.timedelta(days=1))
mm = prev.strftime("%m-%Y")

def show(tag, r):
    t = r.text[:300].replace("\n", " ").replace("\r", " ")
    log.append(f"{tag}: HTTP {r.status_code}, {len(r.content)} bytes, type {r.headers.get('content-type','')[:40]}\n    {t}")

pages = {"TER page": "https://www.amfiindia.com/ter-of-mf-schemes",
         "AUM page": "https://www.amfiindia.com/aum-data/average-aum",
         "Tracking error page": "https://www.amfiindia.com/otherdata/tracking-error",
         "AUM portal (scheme wise)": "https://portal.amfiindia.com/AUMReport_Frm_Po.aspx?rpt=fwise"}
bundles = set()
for k, u in pages.items():
    try:
        r = s.get(u, timeout=30); show(k, r)
        for m in re.findall(r'(?:src|href)=["\']([^"\']+\.js[^"\']*)', r.text):
            bundles.add(m if m.startswith("http") else "https://www.amfiindia.com" + (m if m.startswith("/") else "/" + m))
        for m in sorted(set(re.findall(r'["\'](/?(?:api|modules)/[A-Za-z0-9_\-/\.?=&]+)["\']', r.text)))[:20]:
            log.append(f"    link in {k}: {m}")
    except Exception as e:
        log.append(f"{k}: {e!r}"[:200])

# look inside the page scripts for the data endpoints
for u in list(bundles)[:25]:
    try:
        r = s.get(u, timeout=30)
        hits = sorted(set(re.findall(r'["\'`]((?:https://www\.amfiindia\.com)?/?(?:api|modules)/[A-Za-z0-9_\-/\.?=&{}$]*(?:ter|aum|track|expense|TER|AUM|Track)[A-Za-z0-9_\-/\.?=&{}$]*)["\'`]', r.text)))
        if hits: log.append(f"script {u[-60:]}: {hits[:15]}")
    except Exception as e:
        log.append(f"script {u[-50:]}: {e!r}"[:120])

# guessed data endpoints
guess = [
 ("GET", "https://www.amfiindia.com/api/populate-te-rdata-revised", {"MF_ID": "All", "Year_Id": "2026-2027", "Month": mm, "strCat": "-1", "strType": "-1"}),
 ("POST", "https://www.amfiindia.com/api/populate-te-rdata-revised", {"MF_ID": "All", "Year_Id": "2026-2027", "Month": mm, "strCat": "-1", "strType": "-1"}),
 ("GET", "https://www.amfiindia.com/modules/TERData?MF_ID=All&Month=" + mm, None),
 ("GET", "https://portal.amfiindia.com/DownloadAUMReport_Po.aspx?strType=Fwise&flag=2", None),
 ("GET", "https://www.amfiindia.com/api/average-aum-schemewise", None),
 ("GET", "https://www.amfiindia.com/api/tracking-error-data", None),
]
for meth, u, p in guess:
    try:
        r = s.request(meth, u, params=p if meth == "GET" else None, json=p if meth == "POST" else None, timeout=40)
        show(f"{meth} {u[-70:]}", r)
    except Exception as e:
        log.append(f"{meth} {u[-60:]}: {e!r}"[:200])
open("data/amfi_probe_log.txt", "w").write("\n".join(log) + "\n")
print("\n".join(log)[:3000])
