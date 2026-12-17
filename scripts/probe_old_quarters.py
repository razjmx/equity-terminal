"""Test only: how far back can NSE give quarterly results (we want as many quarters as it has)?
Tries the older NSE results listing (several address variants, asking for everything from the year 2000) for 5 stocks and writes what came back to data/probe/oldq_log.txt.
Nothing on the site uses this; it changes no data files except the log and a few saved sample answers."""
import json, os, re, time, datetime as dt
from curl_cffi import requests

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


def rows_of(j):
    if isinstance(j, list): return j
    if isinstance(j, dict):
        for k in ("data", "results", "rows"):
            if isinstance(j.get(k), list): return j[k]
    return []


def dates_of(rows):
    out = set()
    for r in rows:
        if not isinstance(r, dict): continue
        for k in ("toDate", "to_date", "gfrQuaterEnded", "qe_Date", "period_end", "toDt"):
            if r.get(k): out.add(str(r[k])[:11]); break
    return sorted(out)


def main():
    to = dt.date.today().strftime("%d-%m-%Y")
    variants = []
    for host in ("www.nseindia.com", "www.nseindia.in"):
        base = f"https://{host}/api/corporates-financial-results"
        variants += [
            (host, "listing, no dates", base + "?index=equities&symbol={s}&period=Quarterly"),
            (host, "listing, dates from 01-01-2000", base + "?index=equities&symbol={s}&period=Quarterly&from_date=01-01-2000&to_date=" + to),
            (host, "listing, dates from 01-01-2010", base + "?index=equities&symbol={s}&from_date=01-01-2010&to_date=" + to + "&period=Quarterly&issuer="),
        ]
    sess = {}
    for host, label, url in variants:
        S = sess.get(host) or sess.setdefault(host, session(host))
        for s in STOCKS:
            u = url.format(s=requests.utils.quote(s, safe=""))
            try:
                r = S.get(u, timeout=45)
                if r.status_code != 200:
                    log(f"{host} | {label} | {s}: HTTP {r.status_code}"); time.sleep(1.5); continue
                j = r.json(); rows = rows_of(j); d = dates_of(rows)
                log(f"{host} | {label} | {s}: {len(rows)} rows; period ends {d[:3]} … {d[-3:]} ({len(d)} distinct)")
                if rows and isinstance(rows[0], dict):
                    log("    fields:", sorted(rows[0].keys())[:30])
                    x = next((rows[0][k] for k in rows[0] if "xbrl" in k.lower() and rows[0][k]), None)
                    if x: log("    xbrl link sample:", str(x)[:140])
                if s == "TCS":
                    json.dump(j, open(f"{LOGD}/oldq_sample_{host.split('.')[-1]}_{label[:12].replace(' ','_').replace(',','')}.json", "w"))
            except Exception as e:
                log(f"{host} | {label} | {s}: {type(e).__name__} {str(e)[:100]}")
            time.sleep(1.5)
    open(f"{LOGD}/oldq_log.txt", "w").write("\n".join(LOG) + "\n")


try: main()
finally: open(f"{LOGD}/oldq_log.txt", "w").write("\n".join(LOG) + "\n")
