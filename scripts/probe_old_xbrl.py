"""Test only, step 2: the older NSE results listing gives many quarters. Can our parser read the older XBRL files?
For 5 stocks: lists every quarterly filing (true earliest and latest period end), downloads about 8 of them spread from the oldest to the newest,
runs the parser on each, and writes data/probe/oldxbrl_log.txt. Changes no site data."""
import json, os, re, time, datetime as dt
from curl_cffi import requests
import parse_xbrl as PX

LOGD = "data/probe"; os.makedirs(LOGD, exist_ok=True)
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
STOCKS = ["TCS", "HDFCBANK", "ACC", "360ONE", "RELIANCE"]
LOG = []


def log(*a):
    s = " ".join(str(x) for x in a); print(s, flush=True); LOG.append(s)


def session(host):
    S = requests.Session(impersonate="chrome124")
    S.headers.update({"User-Agent": UA, "Accept": "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9",
                      "Referer": f"https://{host}/companies-listing/corporate-filings-financial-results"})
    for u in (f"https://{host}/", f"https://{host}/companies-listing/corporate-filings-financial-results"):
        try: S.get(u, timeout=25)
        except Exception as e: log("warm", u, type(e).__name__)
        time.sleep(1.2)
    return S


def d8(s):
    try: return dt.datetime.strptime(str(s)[:11], "%d-%b-%Y").date()
    except Exception: return None


def main():
    host = "www.nseindia.com"; S = session(host)
    for sym in STOCKS:
        try:
            r = S.get(f"https://{host}/api/corporates-financial-results?index=equities&symbol={sym}&period=Quarterly", timeout=45)
            rows = r.json() if r.status_code == 200 else []
        except Exception as e:
            log(sym, "listing failed", type(e).__name__); continue
        best = {}
        for x in rows:
            d = d8(x.get("toDate"))
            if not d or not x.get("xbrl") or x["xbrl"] in ("-", ""): continue
            # one filing per period end: consolidated before standalone, then the newest filing
            k = (x.get("consolidated") == "Consolidated", d8(x.get("filingDate")) or dt.date(2000, 1, 1))
            if d not in best or k > best[d][0]: best[d] = (k, x)
        ds = sorted(best)
        log(f"{sym}: {len(rows)} rows, {len(ds)} quarters with an XBRL file, from {ds[0] if ds else None} to {ds[-1] if ds else None}")
        if not ds: continue
        # pick about 8 quarters spread from the oldest to the newest
        pick = sorted({ds[round(i * (len(ds) - 1) / 7)] for i in range(8)})
        for d in pick:
            x = best[d][1]; u = x["xbrl"]
            try:
                rr = S.get(u, timeout=60)
                if rr.status_code != 200: log(f"  {d}: HTTP {rr.status_code} {u[-40:]}"); continue
                out = PX.parse(rr.content, want_end=d.isoformat())
                if out:
                    log(f"  {d} {x.get('consolidated','')[:5]} {u.split('/')[-1][:12]}: parsed OK, {len(rr.content)//1000} KB, keys {sorted(k for k, v in out.items() if v is not None)[:14]}")
                else:
                    log(f"  {d} {u.split('/')[-1][:12]}: parser gave nothing")
                    try:
                        c = PX.contexts(PX.ET.fromstring(rr.content)); g = {}
                        for i, (a, b, dm) in c.items(): g.setdefault((str(a), str(b), dm), []).append(i)
                        for k in sorted(g, key=lambda k: -len(g[k]))[:8]: log(f"    contexts {k[0]} to {k[1]} dims={k[2]}: {len(g[k])}, e.g. {g[k][:2]}")
                    except Exception as e: log("    context summary failed", type(e).__name__)
                    open(f"{LOGD}/oldx_{sym}_{d}.xml", "wb").write(rr.content)   # kept so the layout can be read
            except Exception as e:
                log(f"  {d}: {type(e).__name__} {str(e)[:100]}")
            time.sleep(1.5)
    open(f"{LOGD}/oldxbrl_log.txt", "w").write("\n".join(LOG) + "\n")


try: main()
finally: open(f"{LOGD}/oldxbrl_log.txt", "w").write("\n".join(LOG) + "\n")
