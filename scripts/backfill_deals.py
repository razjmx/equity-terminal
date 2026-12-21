"""Older bulk and block deals from NSE's historical report, merged into data/mkt/deals.json.
Usage: python scripts/backfill_deals.py [months]   (default 6). Safe to repeat: it only replaces the days and kinds it fetches."""
import json, os, sys, time, datetime as dt
try:
    from curl_cffi import requests
    IMP = {"impersonate": "chrome124"}
except Exception:
    import requests; IMP = {}

OUT = "data/mkt/deals.json"; LOG = "data/probe/deals_backfill_log.txt"
os.makedirs("data/probe", exist_ok=True)
H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
     "Accept": "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9", "Referer": "https://www.nseindia.com/report-detail/display-bulk-and-block-deals"}
S = requests.Session(**IMP); S.headers.update(H)
log = []
def say(m): print(m, flush=True); log.append(m)

def warm():
    for u in ("https://www.nseindia.com/", "https://www.nseindia.com/report-detail/display-bulk-and-block-deals"):
        try: S.get(u, timeout=25)
        except Exception: pass
        time.sleep(1.2)

def num(v):
    try: return float(str(v).replace(",", "")) if str(v).strip() not in ("", "-", "None") else None
    except Exception: return None

def iso(s):
    s = str(s or "").strip()
    for f in ("%d-%b-%Y", "%Y-%m-%d", "%d-%m-%Y", "%d %b %Y"):
        try: return dt.datetime.strptime(s[:11] if f == "%d-%b-%Y" else s, f).strftime("%Y-%m-%d")
        except Exception: pass
    return None

def pick(r, *keys):
    for k in keys:
        if k in r and r[k] not in (None, ""): return r[k]
    return None

def fetch(kind, a, b):
    opt = "bulk_deals" if kind == "Bulk" else "block_deals"
    url = f"https://www.nseindia.com/api/historicalOR/bulk-block-short-deals?optionType={opt}&from={a:%d-%m-%Y}&to={b:%d-%m-%Y}"
    for i in range(4):
        try:
            r = S.get(url, timeout=45)
            if r.status_code == 200:
                j = r.json(); return j.get("data", j) if isinstance(j, dict) else j
            say(f"  {kind} {a}..{b}: HTTP {r.status_code}")
        except Exception as e: say(f"  {kind} {a}..{b}: {type(e).__name__}")
        time.sleep(3 + i * 3)
        if i == 1: warm()
    return None

months = int(sys.argv[1]) if len(sys.argv) > 1 else 6
today = dt.date.today(); start = today - dt.timedelta(days=int(months * 30.5))
warm()
got = {}
a = start
while a <= today:
    b = min(a + dt.timedelta(days=27), today)
    for kind in ("Bulk", "Block"):
        data = fetch(kind, a, b)
        if data is None: say(f"{kind} {a}..{b}: failed"); continue
        n = 0
        for r in data:
            d = iso(pick(r, "BD_DT_DATE", "date", "Date"))
            s = pick(r, "BD_SYMBOL", "symbol", "Symbol")
            if not d or not s: continue
            side = str(pick(r, "BD_BUY_SELL", "buySell", "Buy/Sell") or "")[:1].upper()
            got.setdefault((d, kind), []).append({"d": d, "k": kind, "s": s, "n": pick(r, "BD_SCRIP_NAME", "securityName", "Security Name"),
                "c": pick(r, "BD_CLIENT_NAME", "clientName", "Client Name"), "t": side,
                "q": num(pick(r, "BD_QTY_TRD", "quantityTraded", "Quantity Traded")), "p": num(pick(r, "BD_TP_WATP", "tradePrice", "Trade Price / Wght. Avg. Price"))}); n += 1
        say(f"{kind} {a}..{b}: {n} rows")
        time.sleep(1.5)
    a = b + dt.timedelta(days=1)
if not got: say("nothing fetched, file left unchanged"); open(LOG, "w").write("\n".join(log)); sys.exit(1)
try: old = json.load(open(OUT)); rows = old["rows"]
except Exception: old, rows = {"at": ""}, []
rows = [r for r in rows if (r["d"], r["k"]) not in got] + [x for v in got.values() for x in v]
rows.sort(key=lambda r: (r["d"], r["k"], r["s"]))
json.dump({"at": old.get("at") or dt.datetime.utcnow().strftime("%Y-%m-%d %H:%M"), "rows": rows}, open(OUT, "w"), separators=(",", ":"), ensure_ascii=False)
ds = sorted({r["d"] for r in rows}); say(f"deals.json now {len(rows)} rows, {len(ds)} days, {ds[0]} to {ds[-1]}")
open(LOG, "w").write("\n".join(log))
