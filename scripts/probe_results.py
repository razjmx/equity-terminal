"""Probe: how many quarters of results does NSE's corporate financial results feed give, and which fields? Writes data/probe/fin_log.txt
and data/probe/fin_*.json. Nothing here is used by the site."""
import json, os, re, time
try:
    from curl_cffi import requests as _cr
    requests = _cr; _IMP = {"impersonate": "chrome124"}
except Exception:
    import requests; _IMP = {}
OUT = "data/probe"; os.makedirs(OUT, exist_ok=True)
H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
     "Accept": "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9", "Referer": "https://www.nseindia.com/companies-listing/corporate-filings-financial-results"}
S = requests.Session(**_IMP); S.headers.update(H)
LOG = []


def log(*a):
    s = " ".join(str(x) for x in a); print(s, flush=True); LOG.append(s)


def warm():
    for u in ("https://www.nseindia.com/", "https://www.nseindia.com/companies-listing/corporate-filings-financial-results"):
        try: S.get(u, timeout=25)
        except Exception: pass
        time.sleep(1.2)


def get(url, tries=3):
    for i in range(tries):
        try:
            r = S.get(url, timeout=40)
            if r.status_code == 200: return r
            log(f"   status {r.status_code} {url}")
        except Exception as e:
            log(f"   ERROR {type(e).__name__}: {str(e)[:100]}")
        time.sleep(2 + 2 * i)
        if i == 1: warm()
    return None


warm()
for sym in ("TCS", "RELIANCE", "HDFCBANK", "SUZLON", "ITC"):
    log(f"=== {sym} ===")
    for tag, qs in (("a", "index=equities&symbol={s}&period=Quarterly"),
                    ("b", "index=equities&symbol={s}&period=Quarterly&from_date=01-01-2022&to_date=04-12-2026")):
        url = "https://www.nseindia.com/api/corporates-financial-results?" + qs.format(s=sym)
        r = get(url)
        if r is None: log(f"[{sym}{tag}] failed"); continue
        try: j = r.json()
        except Exception: log(f"[{sym}{tag}] not JSON: {r.text[:150]!r}"); continue
        rows = j if isinstance(j, list) else (j.get("data") or [])
        log(f"[{sym}{tag}] {len(rows)} rows, {len(r.content)} bytes")
        if not rows: continue
        ends = sorted({(x.get("toDate") or x.get("to_date") or "") for x in rows})
        log("   period ends:", ends[:30])
        log("   consolidated flags:", sorted({str(x.get("consolidated")) for x in rows}), "audited:", sorted({str(x.get("audited")) for x in rows}))
        log("   keys:", sorted(rows[0].keys()))
        log("   first row:", json.dumps(rows[0], ensure_ascii=False)[:1400])
        json.dump(rows, open(f"{OUT}/fin_{sym}_{tag}.json", "w"), ensure_ascii=False)
        if tag == "a":
            xb = next((x.get("xbrl") for x in rows if str(x.get("xbrl") or "").startswith("http")), None)
            if xb:
                rx = get(xb)
                if rx is not None:
                    t = rx.text
                    log(f"   XBRL {len(rx.content)} bytes {rx.headers.get('content-type','')[:40]} from {xb}")
                    log("   XBRL start:", t[:300].replace("\n", " "))
                    tags = re.findall(r"<in-bse-fin:(\w+)", t) or re.findall(r"<(?:\w+:)?(\w+)[ >]", t)
                    log("   XBRL tag sample:", sorted(set(tags))[:60])
                    open(f"{OUT}/fin_{sym}_xbrl.xml", "w").write(t[:300000])
    time.sleep(1)
open(f"{OUT}/fin_log.txt", "w").write("\n".join(LOG))
