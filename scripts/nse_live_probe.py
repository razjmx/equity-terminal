"""Can GitHub's servers read NSE's live index levels? Tries https://www.nseindia.com/api/allIndices (the feed behind NSE's
Market Watch page) with a browser-like session and writes the result to data/nse_live_probe_log.txt. Prices are not saved."""
import json, time, requests

H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
     "Accept": "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9", "Referer": "https://www.nseindia.com/market-data/live-market-indices"}
log = []
s = requests.Session(); s.headers.update(H)
for step, url in (("home", "https://www.nseindia.com/"), ("page", "https://www.nseindia.com/market-data/live-market-indices")):
    try:
        r = s.get(url, timeout=25); log.append(f"{step}: HTTP {r.status_code}, cookies {len(s.cookies)}")
    except Exception as e:
        log.append(f"{step}: {e!r}"[:200])
    time.sleep(1.5)
for n in range(3):
    try:
        r = s.get("https://www.nseindia.com/api/allIndices", timeout=25)
        log.append(f"allIndices try {n+1}: HTTP {r.status_code}, {len(r.content)} bytes")
        if r.status_code == 200:
            j = r.json(); d = j.get("data", [])
            log.append(f"  indices returned: {len(d)}; timestamp: {j.get('timestamp') or (j.get('marketStatus') or {}).get('tradeDate')}")
            names = [x.get("index") for x in d]
            for want in ("NIFTY SMALLCAP 500", "NIFTY MICROCAP 250", "NIFTY NEXT 50", "NIFTY 200", "NIFTY SMALLCAP 50"):
                log.append(f"  {want}: {'present' if want in names else 'missing'}")
            log.append("  fields: " + ", ".join(sorted(d[0].keys()))[:300] if d else "  no rows")
            break
        else:
            log.append("  body starts: " + r.text[:120].replace("\n", " "))
    except Exception as e:
        log.append(f"allIndices try {n+1}: {e!r}"[:200])
    time.sleep(3)
open("data/nse_live_probe_log.txt", "w").write("\n".join(log) + "\n")
print("\n".join(log))
