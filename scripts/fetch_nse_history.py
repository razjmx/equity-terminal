"""Older quarters for every stock: NSE's older Financial Results listing keeps each company's quarterly filings (with an XBRL file from about 2017 or 2019),
far more than the 7 quarters of the newer feed. This reads each stock's listing, downloads every quarterly XBRL file in it (one filing per quarter, on the
same basis as the current results: consolidated if the company files it, else standalone), reads it with parse_xbrl.py and keeps the figures in
data/nsefin_h/SYMBOL.json (Rs lakh). Quarters already stored are not downloaded again, and a stock finished in the last HIST_REFRESH_DAYS days is skipped, so
the job can be run again and again until every stock is done: it stops by itself after HIST_BUDGET_MIN minutes so the commit step still runs.
HIST_FROM (default 2016-01-01) is the oldest period end wanted, HIST_ONLY=SYM1,SYM2 tests a few stocks."""
import csv, json, os, sys, time, datetime as dt, threading
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import parse_xbrl

OUT, LOGD, XDIR = "data/nsefin_h", "data/probe", "data/nsefin_x"
os.makedirs(OUT, exist_ok=True); os.makedirs(LOGD, exist_ok=True)
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
FROM = dt.date.fromisoformat(os.environ.get("HIST_FROM", "2016-01-01"))
BUDGET = float(os.environ.get("HIST_BUDGET_MIN", "320")) * 60
REFRESH = int(os.environ.get("HIST_REFRESH_DAYS", "60"))
WORKERS = int(os.environ.get("HIST_WORKERS", "3"))
T0 = time.time(); LOG = []; LOCK = threading.RLock(); LOCAL = threading.local()
STATS = {"stocks_done": 0, "no_listing": 0, "no_files": 0, "quarters_ok": 0, "parse_fail": 0, "net_fail": 0, "skipped_time": 0, "skipped_fresh": 0}


def log(*a):
    s = " ".join(str(x) for x in a); print(s, flush=True)
    with LOCK: LOG.append(s)


def session():
    from curl_cffi import requests
    S = requests.Session(impersonate="chrome124")
    S.headers.update({"User-Agent": UA, "Accept": "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9",
                      "Referer": "https://www.nseindia.com/companies-listing/corporate-filings-financial-results"})
    for u in ("https://www.nseindia.com/", "https://www.nseindia.com/companies-listing/corporate-filings-financial-results"):
        try: S.get(u, timeout=25)
        except Exception: pass
        time.sleep(0.8)
    return S


def sess():
    if not hasattr(LOCAL, "s"): LOCAL.s = session()
    return LOCAL.s


def d8(s):
    try: return dt.datetime.strptime(str(s)[:11], "%d-%b-%Y").date()
    except Exception: return None


FAILS = {"n": 0, "run": 0}      # run = stocks in a row with no listing; NSE has probably blocked this runner when it keeps growing


def listing(sym):
    from urllib.parse import quote
    for t in range(3):
        try:
            r = sess().get(f"https://www.nseindia.com/api/corporates-financial-results?index=equities&symbol={quote(sym, safe='')}&period=Quarterly", timeout=45)
            if r.status_code == 200:
                j = r.json()
                if isinstance(j, list): FAILS["run"] = 0; return j
                with LOCK:
                    FAILS["n"] += 1
                    if FAILS["n"] <= 6: log(f"  {sym}: HTTP 200 but not a list: {str(j)[:160]}")
            else:
                with LOCK:
                    FAILS["n"] += 1
                    if FAILS["n"] <= 6: log(f"  {sym}: HTTP {r.status_code}: {r.text[:160]!r}")
        except Exception as e:
            with LOCK:
                FAILS["n"] += 1
                if FAILS["n"] <= 6: log(f"  {sym}: {type(e).__name__}: {str(e)[:160]}")
        time.sleep(2 + 2 * t)
        if t == 1:
            try: LOCAL.s = session()
            except Exception: pass
    return None


def download(url):
    for t in range(3):
        try:
            r = sess().get(url, timeout=60); b = r.content
            if r.status_code == 200 and (b[:200].lstrip().startswith(b"<?xml") or b"xbrl" in b[:3000].lower()): return b
        except Exception: pass
        time.sleep(2 + 2 * t)
        if t == 1:
            try: LOCAL.s = session()
            except Exception: pass
    return None


def plan(rows, basis_hint=None):
    """one filing per quarter end from the listing rows: (basis, {date: (url, key)}). The basis is consolidated if the company files it (or the hint), else standalone;
    a quarter without a filing on that basis is left out, so figures of two bases are never mixed."""
    by = {"C": {}, "S": {}}
    for r in rows:
        d = d8(r.get("toDate")); u = r.get("xbrl") or ""
        if not d or d < FROM or not u.startswith("http") or u.rstrip("/").endswith("/-"): continue
        k = "C" if str(r.get("consolidated", "")).lower().startswith("consolidated") else "S"
        key = str(d8(r.get("filingDate")) or "") + "|" + str(r.get("exchdisstime") or r.get("broadCastDate") or "")
        old = by[k].get(d)
        if not old or key >= old[1]: by[k][d] = (u, key)
    k = ("C" if basis_hint == "consolidated" else "S" if basis_hint == "standalone" else ("C" if by["C"] else "S"))
    if not by[k] and by["C" if k == "S" else "S"] and not basis_hint: k = "C" if k == "S" else "S"
    return ("consolidated" if k == "C" else "standalone"), by[k]


def fname(sym): return sym.replace("&", "_")


def one(sym):
    if time.time() - T0 > BUDGET: STATS["skipped_time"] += 1; return
    p = f"{OUT}/{fname(sym)}.json"
    try: st = json.load(open(p))
    except Exception: st = {"q": [], "src": {}, "bad": {}}
    if st.get("done") and (dt.date.today() - dt.date.fromisoformat(st["done"])).days < REFRESH: STATS["skipped_fresh"] += 1; return
    if FAILS["run"] >= 60: STATS["skipped_time"] += 1; return      # NSE is refusing this runner: stop wasting the run, try again later
    rows = listing(sym)
    if rows is None:
        STATS["no_listing"] += 1
        with LOCK:
            FAILS["run"] += 1
            if FAILS["run"] == 60: log("NSE returned no listing for 60 stocks in a row: stopping early (blocked or rate limited). Run again in an hour or two.")
        return
    hint = None
    try: hint = json.load(open(f"{XDIR}/{fname(sym)}.json")).get("basis")
    except Exception: pass
    basis, qs = plan(rows, hint)
    if st.get("basis") and st["basis"] != basis: st = {"q": [], "src": {}, "bad": {}}      # basis changed: start this stock again
    if not qs: STATS["no_files"] += 1; st.update({"symbol": sym, "basis": basis, "unit": "lakh", "done": dt.date.today().isoformat()}); json.dump(st, open(p, "w"), separators=(",", ":")); return
    complete = True
    for d in sorted(qs, reverse=True):
        url, key = qs[d]; di = d.isoformat()
        if st["src"].get(di) == key: continue
        if time.time() - T0 > BUDGET: complete = False; STATS["skipped_time"] += 1; break
        b = download(url); time.sleep(0.25)
        if b is None: STATS["net_fail"] += 1; complete = False; continue
        try: q = parse_xbrl.parse(b, di)
        except Exception: q = None
        st["src"][di] = key
        if q is None:
            STATS["parse_fail"] += 1; st["bad"][di] = 1
            if STATS["parse_fail"] <= 4:
                with LOCK: open(f"{LOGD}/hist_fail_{fname(sym)}_{di}.xml", "wb").write(b)      # a few unreadable files are kept so their layout can be read
            continue
        q["d"] = di; st["q"] = [x for x in st["q"] if x["d"] != di] + [q]; st["bad"].pop(di, None); STATS["quarters_ok"] += 1
    st["q"].sort(key=lambda x: x["d"])
    st.update({"symbol": sym, "basis": basis, "unit": "lakh"})
    if complete: st["done"] = dt.date.today().isoformat(); STATS["stocks_done"] += 1
    json.dump(st, open(p, "w"), ensure_ascii=False, separators=(",", ":"))
    if STATS["stocks_done"] <= 3 and st["q"]: log(f"sample {sym}: {len(st['q'])} quarters {st['q'][0]['d']} to {st['q'][-1]['d']}, {len(st['bad'])} unreadable; newest {json.dumps(st['q'][-1])[:300]}")


def main():
    try: syms = [r["symbol"].strip() for r in csv.DictReader(open(__import__("uni").PATH, newline="", encoding="utf-8-sig")) if (r.get("symbol") or "").strip()]
    except Exception as e:
        log("universe list failed", type(e).__name__); raise
    only = {x.strip() for x in os.environ.get("HIST_ONLY", "").split(",") if x.strip()}
    if only: syms = [s for s in syms if s in only]
    log(f"stocks {len(syms)}, from {FROM}, budget {BUDGET/60:.0f} min")
    with ThreadPoolExecutor(WORKERS) as ex: list(ex.map(one, syms))
    n = sum(1 for f in os.listdir(OUT) if f.endswith(".json"))
    log(f"history: {STATS}; files in {OUT}: {n}; {(time.time()-T0)/60:.0f} min")
    open(f"{LOGD}/history_log.txt", "w").write("\n".join(LOG[-300:]))


if __name__ == "__main__":
    try: main()
    finally: open(f"{LOGD}/history_log.txt", "w").write("\n".join(LOG[-300:]))
