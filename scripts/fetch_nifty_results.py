"""Step 1 of the 8-quarter results build (all stocks in data/universe.csv, Nifty 50 first).
Pulls NSE's own results feed (the one behind the Financial Results tab) for every Nifty 50 stock and saves the raw answer to data/nsefin_raw/SYMBOL.json,
then writes data/probe/nsefin_log.txt describing what came back (shape, number of quarters, dates). Nothing on the site uses these files yet;
step 2 turns them into data/nsefin/SYMBOL.json once the shape is confirmed."""
import json, os, re, time
from curl_cffi import requests

RAW = "data/nsefin_raw"; LOGD = "data/probe"
os.makedirs(RAW, exist_ok=True); os.makedirs(LOGD, exist_ok=True)
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
FALLBACK = "ADANIENT ADANIPORTS APOLLOHOSP ASIANPAINT AXISBANK BAJAJ-AUTO BAJFINANCE BAJAJFINSV BEL BHARTIARTL CIPLA COALINDIA DRREDDY EICHERMOT ETERNAL GRASIM HCLTECH HDFCBANK HDFCLIFE HINDALCO HINDUNILVR ICICIBANK INDIGO INFY ITC JIOFIN JSWSTEEL KOTAKBANK LT M&M MARUTI NESTLEIND NTPC ONGC POWERGRID RELIANCE SBILIFE SBIN SHRIRAMFIN SUNPHARMA TATACONSUM TMPV TATASTEEL TCS TECHM TITAN TRENT ULTRACEMCO WIPRO".split()
LOG = []


def log(*a):
    s = " ".join(str(x) for x in a); print(s, flush=True); LOG.append(s)


def session(host):
    S = requests.Session(impersonate="chrome124")
    S.headers.update({"User-Agent": UA, "Accept": "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9",
                      "Referer": f"https://{host}/get-quote/equity/TCS/Tata-Consultancy-Services-Limited"})
    for u in (f"https://{host}/", f"https://{host}/get-quote/equity/TCS/Tata-Consultancy-Services-Limited"):
        try: S.get(u, timeout=25)
        except Exception as e: log("warm", u, type(e).__name__)
        time.sleep(1.2)
    return S


def outline(o, d=0, maxd=4):
    if d > maxd: return "…"
    if isinstance(o, dict): return {k: outline(v, d + 1, maxd) for k, v in list(o.items())[:40]}
    if isinstance(o, list): return [f"list[{len(o)}]", outline(o[0], d + 1, maxd)] if o else []
    return str(o)[:80]


def nifty50(S):
    """Current Nifty 50 members from NSE's own published list (CSV), so index changes and symbol changes are picked up automatically."""
    for u in ("https://nsearchives.nseindia.com/content/indices/ind_nifty50list.csv",
              "https://www.niftyindices.com/IndexConstituent/ind_nifty50list.csv"):
        try:
            r = S.get(u, timeout=30)
            if r.status_code != 200: log("index list", u.split("/")[2], r.status_code); continue
            lines = [l for l in r.text.splitlines() if l.strip()]
            head = [h.strip().lower() for h in lines[0].split(",")]
            k = head.index("symbol")
            syms = [l.split(",")[k].strip() for l in lines[1:] if len(l.split(",")) > k and l.split(",")[k].strip()]
            if len(syms) >= 45:
                log("index list ok:", len(syms), "from", u.split("/")[2]); return syms
        except Exception as e: log("index list failed", type(e).__name__)
    log("using built-in list")
    return FALLBACK


def main():
    host = "www.nseindia.in"
    S = session(host)
    try: names = nifty50(session("www.nseindia.com"))
    except Exception: names = FALLBACK
    # every stock on the site (data/universe_all.csv when present, else universe.csv), with the Nifty 50 first so they are always refreshed even if a run is cut short
    try:
        import csv
        rows = list(csv.DictReader(open(__import__("uni").PATH, newline="", encoding="utf-8-sig")))
        allsym = [r["symbol"].strip() for r in rows if (r.get("symbol") or "").strip()]
        names = list(dict.fromkeys(list(names) + allsym))
    except Exception as e: log("universe list failed", type(e).__name__)
    log("symbols:", len(names), names[:5], "…")
    base = f"https://{host}/api/NextApi/apiClient/GetQuoteApi?functionName=getIntegratedFilingData&symbol="
    ok = 0
    for i, sym in enumerate(names):
        got = None
        for t in range(3):
            try:
                r = S.get(base + requests.utils.quote(sym, safe=""), timeout=45)
                if r.status_code == 200: got = r.json(); break
                log(f"{sym}: HTTP {r.status_code}")
            except Exception as e:
                log(f"{sym}: {type(e).__name__}")
            time.sleep(2 + 2 * t)
            if t == 1: S = session(host)
        if got is None: continue
        json.dump(got, open(f"{RAW}/{sym.replace('&','_')}.json", "w"), ensure_ascii=False, separators=(",", ":"))
        ok += 1
        if i < 2:
            log(f"--- {sym} outline:", json.dumps(outline(got), ensure_ascii=False)[:3500])
        time.sleep(0.7)
    log(f"Nifty results raw: {ok} of {len(names)} saved")
    open(f"{LOGD}/nsefin_log.txt", "w").write("\n".join(LOG))


if __name__ == "__main__":
    main()
