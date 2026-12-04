"""Probe v3 (NSE results): (1) latest period per stock, sorted by real date; (2) one XBRL file: fields and units; (3) extra settings for results-comparision.
Writes data/probe/fin_log.txt and data/probe/fin_*. Nothing here is used by the site."""
import json, os, re, time, datetime as dt
from curl_cffi import requests
OUT = "data/probe"; os.makedirs(OUT, exist_ok=True)
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
LOG = []


def log(*a):
    s = " ".join(str(x) for x in a); print(s, flush=True); LOG.append(s)


S = requests.Session(impersonate="chrome124")
S.headers.update({"User-Agent": UA, "Accept": "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9", "Referer": "https://www.nseindia.com/"})
for u in ("https://www.nseindia.com/", "https://www.nseindia.com/market-data/live-equity-market"):
    try: S.get(u, timeout=25)
    except Exception: pass
    time.sleep(1.5)
API = "https://www.nseindia.com/api/"


def d(s):
    for f in ("%d-%b-%Y", "%d-%B-%Y"):
        try: return dt.datetime.strptime(s, f)
        except Exception: pass
    return None


def jget(url):
    try:
        r = S.get(url, timeout=40)
        if r.status_code != 200: log(f"   status {r.status_code} {url}"); return None
        return r.json()
    except Exception as e:
        log(f"   ERROR {type(e).__name__} {url}"); return None


# 1. latest period per stock
xb_first = None
for sym in ("TCS", "RELIANCE", "HDFCBANK", "ITC", "SUZLON"):
    j = jget(API + f"corporates-financial-results?index=equities&symbol={sym}&period=Quarterly")
    rows = j if isinstance(j, list) else []
    rows = [r for r in rows if d(r.get("toDate"))]
    rows.sort(key=lambda r: d(r["toDate"]), reverse=True)
    log(f"=== {sym}: {len(rows)} filings; newest 8 ===")
    for r in rows[:8]:
        log(f"   {r['toDate']} {r.get('consolidated')} {r.get('audited')} {r.get('cumulative')} filed {r.get('filingDate')} xbrl={'Y' if r.get('xbrl') else 'N'}")
    if sym == "TCS":
        xb_first = next((r for r in rows if r.get("consolidated") == "Consolidated" and r.get("xbrl")), None)
    time.sleep(1.2)
for sym in ("TCS", "HDFCBANK"):
    j = jget(API + f"results-comparision?symbol={sym}")
    rows = (j or {}).get("resCmpData") or (j if isinstance(j, list) else [])
    log(f"=== compare {sym}: ends", sorted([x.get("re_to_dt") for x in rows], key=lambda s: d((s or '').title()) or dt.datetime(1900, 1, 1)), "top-level keys:", list((j or {}).keys()) if isinstance(j, dict) else "list")

# 2. one XBRL
if xb_first:
    url = xb_first["xbrl"]
    try:
        r = S.get(url, timeout=60)
        t = r.text
        log(f"=== XBRL {xb_first['toDate']} {len(r.content)} bytes {r.status_code} {url}")
        open(f"{OUT}/fin_tcs.xml", "w").write(t[:400000])
        log("start:", t[:400].replace("\n", " "))
        el = re.findall(r"<(?:[\w-]+:)?([A-Za-z0-9_]+)[ >][^<]{0,80}", t)
        tagvals = re.findall(r"<(?:[\w-]+:)?([A-Za-z0-9_]+)\b[^>]*contextRef=\"([^\"]+)\"[^>]*>([^<]{1,40})<", t)
        seen = {}
        for tg, cx, v in tagvals:
            seen.setdefault(tg, (cx, v))
        log(f"distinct data tags: {len(seen)}")
        for tg, (cx, v) in list(seen.items())[:90]: log(f"   {tg} [{cx}] = {v}")
        log("contexts sample:", sorted(set(re.findall(r'<(?:xbrli:)?context id="([^"]+)"', t)))[:12])
    except Exception as e:
        log("XBRL failed", type(e).__name__, str(e)[:100])

# 3. extra settings for comparison
for q in ("&period=Quarterly", "&index=equities", "&consolidated=Consolidated", "&period=Annual", "&from_date=01-01-2020&to_date=04-12-2026"):
    j = jget(API + f"results-comparision?symbol=TCS{q}")
    rows = (j or {}).get("resCmpData") or (j if isinstance(j, list) else [])
    log(f"[compare TCS{q}] rows={len(rows)}", sorted(x.get("re_to_dt") for x in rows)[:12] if rows else "")
    time.sleep(1)
open(f"{OUT}/fin_log.txt", "w").write("\n".join(LOG))
