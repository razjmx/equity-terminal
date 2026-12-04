"""Probe v2: how many quarters of results does NSE give, and which fields? Tries several browser fingerprints, warm-up pages and endpoints.
Writes data/probe/fin_log.txt and data/probe/fin_*.json. Nothing here is used by the site."""
import json, os, re, time
try:
    from curl_cffi import requests as requests
except Exception:
    import requests
OUT = "data/probe"; os.makedirs(OUT, exist_ok=True)
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
LOG = []


def log(*a):
    s = " ".join(str(x) for x in a); print(s, flush=True); LOG.append(s)


def session(imp, ref):
    try: S = requests.Session(impersonate=imp)
    except Exception as e: log(f"   (cannot use {imp}: {type(e).__name__})"); return None
    S.headers.update({"User-Agent": UA, "Accept": "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9", "Referer": ref})
    return S


WARM = {"home": ["https://www.nseindia.com/"],
        "live": ["https://www.nseindia.com/", "https://www.nseindia.com/market-data/live-equity-market"],
        "filings": ["https://www.nseindia.com/", "https://www.nseindia.com/companies-listing/corporate-filings-financial-results"]}
API = "https://www.nseindia.com/api/"
VARS = [("control_ipo", API + "ipo-current-issue"),
        ("results_tcs", API + "corporates-financial-results?index=equities&symbol=TCS&period=Quarterly"),
        ("compare_tcs", API + "results-comparision?symbol=TCS"),
        ("results_all", API + "corporates-financial-results?index=equities&period=Quarterly"),
        ("results_range", API + "corporates-financial-results?index=equities&symbol=TCS&period=Quarterly&from_date=01-01-2023&to_date=04-12-2026")]
good = None
for imp in ("chrome124", "chrome131", "chrome120", "safari17_0"):
    for wk, ref in (("live", "https://www.nseindia.com/"), ("filings", "https://www.nseindia.com/companies-listing/corporate-filings-financial-results"), ("home", "https://www.nseindia.com/")):
        S = session(imp, ref)
        if S is None: break
        for u in WARM[wk]:
            try: S.get(u, timeout=25)
            except Exception: pass
            time.sleep(1.5)
        res = []
        for tag, url in VARS:
            try:
                r = S.get(url, timeout=40); res.append(f"{tag}={r.status_code}")
                if r.status_code == 200 and tag != "control_ipo":
                    try: j = r.json()
                    except Exception: continue
                    n = len(j) if isinstance(j, list) else len(j.get("data") or j.get("resCmpData") or [])
                    log(f"   OK {tag}: {n} rows, {len(r.content)} bytes")
                    json.dump(j, open(f"{OUT}/fin_{tag}.json", "w"), ensure_ascii=False)
                    good = good or (imp, wk)
            except Exception as e:
                res.append(f"{tag}=ERR:{type(e).__name__}")
            time.sleep(1.2)
        log(f"[{imp} / warm={wk}] " + " ".join(res))
    if good: break
log("working config:", good)

# detail: describe the saved responses
for tag in ("results_tcs", "compare_tcs", "results_all", "results_range"):
    p = f"{OUT}/fin_{tag}.json"
    if not os.path.exists(p): continue
    j = json.load(open(p))
    rows = j if isinstance(j, list) else (j.get("data") or j.get("resCmpData") or [])
    log(f"=== {tag}: {len(rows)} rows ===")
    if rows:
        ends = sorted({str(x.get("toDate") or x.get("re_to_dt") or x.get("to_date") or "") for x in rows})
        log("   period ends:", ends[:40])
        log("   keys:", sorted(rows[0].keys()))
        log("   first row:", json.dumps(rows[0], ensure_ascii=False)[:1500])
open(f"{OUT}/fin_log.txt", "w").write("\n".join(LOG))
