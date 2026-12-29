"""Step 3 of the results build: the full profit and loss for each quarter, from the XBRL file NSE links to in its results feed.
Reads data/nsefin_raw/SYMBOL.json (step 1), downloads each stock's latest 8 quarterly XBRL files, reads them with parse_xbrl.py and keeps the figures in
data/nsefin_x/SYMBOL.json (Rs lakh). Quarters already stored are not downloaded again (unless the company re-filed), so the first run does the bulk of the work
and later runs only fetch new filings. The newest quarter of every stock is fetched first, then the one before, and so on, so a run that stops on its time budget
still leaves the recent quarters complete. Set XBRL_BUDGET_MIN to change the time budget (default 140 minutes), XBRL_ONLY=SYM1,SYM2 to test a few stocks."""
import glob, json, os, sys, time, datetime as dt, threading
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import parse_xbrl

RAW, OUT, LOGD = "data/nsefin_raw", "data/nsefin_x", "data/probe"
os.makedirs(OUT, exist_ok=True); os.makedirs(LOGD, exist_ok=True)
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
BUDGET = float(os.environ.get("XBRL_BUDGET_MIN", "140")) * 60
WORKERS = int(os.environ.get("XBRL_WORKERS", "3"))
KEEP = 8
TRY = 3          # raise this when the reader is improved: files that could not be read are then downloaded once more
LATER = []       # unread files, tried again at the end when the quarters before them are in
BAD = []         # why each unread file failed -> data/probe/xbrl_bad.txt
T0 = time.time()
LOG = []; LOCK = threading.RLock(); LOCAL = threading.local()


def log(*a):
    s = " ".join(str(x) for x in a); print(s, flush=True)
    with LOCK: LOG.append(s)


def qdate(s):
    try: return dt.datetime.strptime(s.strip(), "%d %b %Y").strftime("%Y-%m-%d")
    except Exception: return None


def session():
    from curl_cffi import requests
    S = requests.Session(impersonate="chrome124")
    S.headers.update({"User-Agent": UA, "Accept": "*/*", "Accept-Language": "en-US,en;q=0.9", "Referer": "https://www.nseindia.in/"})
    for u in ("https://www.nseindia.in/", "https://www.nseindia.com/"):
        try: S.get(u, timeout=25)
        except Exception: pass
        time.sleep(0.5)
    return S


def sess():
    if not hasattr(LOCAL, "s"): LOCAL.s = session()
    return LOCAL.s


def download(url):
    """bytes of the XBRL file, or None (network problem; try again later)"""
    for t in range(3):
        try:
            r = sess().get(url, timeout=60)
            b = r.content
            if r.status_code == 200 and (b[:200].lstrip().startswith(b"<?xml") or b"xbrl" in b[:3000].lower()): return b
            log(f"  HTTP {r.status_code} {len(b)} bytes {url[-40:]}")
        except Exception as e:
            log(f"  {type(e).__name__} {url[-40:]}")
        time.sleep(2 + 2 * t)
        if t == 1:
            try: LOCAL.s = session()
            except Exception: pass
    return None


def plan(symbols=None):
    """(rank, symbol, date, url, filed_at, basis) for the newest KEEP quarters of every stock in the raw feed; rank 0 = newest quarter"""
    jobs, meta = [], {}
    for f in sorted(glob.glob(f"{RAW}/*.json")):
        name = os.path.basename(f)[:-5]
        if symbols and name not in symbols: continue
        try: rows = json.load(open(f))
        except Exception: continue
        if not isinstance(rows, list) or not rows: continue
        by = {"C": {}, "S": {}}
        for r in rows:
            d = qdate(r.get("gfrQuaterEnded") or "")
            url = r.get("gfrXbrlFname") or ""
            if not d or not url: continue
            k = "C" if str(r.get("gfrConsolidated", "")).lower().startswith("cons") else "S"
            at = r.get("gfSystym") or ""
            old = by[k].get(d)
            if not old or at >= old[1]: by[k][d] = (url, at)
        k = "C" if by["C"] else "S"
        qs = sorted(by[k].items(), reverse=True)[:KEEP]
        meta[name] = ("consolidated" if k == "C" else "standalone", rows[0].get("gfrsymbol") or name)
        for rank, (d, (url, at)) in enumerate(qs): jobs.append((rank, name, d, url, at))
    jobs.sort(key=lambda j: (j[0], j[1]))
    return jobs, meta


def load(name):
    p = f"{OUT}/{name}.json"
    try: return json.load(open(p))
    except Exception: return {"q": [], "src": {}}


def main():
    only = {x.strip().replace("&", "_") for x in os.environ.get("XBRL_ONLY", "").split(",") if x.strip()} or None
    jobs, meta = plan(only)
    store = {n: load(n) for n in meta}
    todo = []
    for rank, n, d, url, at in jobs:
        s = store[n]
        if s.get("src", {}).get(d) == at and not 0 < s.get("bad", {}).get(d, 0) < TRY: continue          # already have this exact filing, or it was tried with this reader
        todo.append((rank, n, d, url, at))
    log(f"stocks {len(meta)}, quarters wanted {len(jobs)}, to download {len(todo)}, budget {BUDGET/60:.0f} min")
    stats = {"ok": 0, "parse_fail": 0, "net_fail": 0, "skipped_time": 0}
    shown = [0, 0]

    def flush(names=None):
        for n in (names or list(store)):
            s = store[n]
            keep = sorted({q["d"]: q for q in s.get("q", [])}.values(), key=lambda q: q["d"])[-KEEP:]
            if not keep and not s.get("src"): continue
            ds = {q["d"] for q in keep}
            s["q"] = keep; s["src"] = {d: a for d, a in s.get("src", {}).items() if d in ds or s.get("bad", {}).get(d)}
            s.update({"symbol": meta[n][1], "basis": meta[n][0], "unit": "lakh"})
            json.dump(s, open(f"{OUT}/{n}.json", "w"), ensure_ascii=False, separators=(",", ":"))

    def work(job):
        rank, n, d, url, at = job
        if time.time() - T0 > BUDGET: stats["skipped_time"] += 1; return
        b = download(url)
        time.sleep(0.25)
        if b is None: stats["net_fail"] += 1; return
        try: q = parse_xbrl.parse(b, d)
        except Exception as e:
            q = None
            if shown[1] < 3: shown[1] += 1; log(f"parse error {n} {d}: {type(e).__name__} {str(e)[:120]}")
        if q is None:
            try:
                z = json.load(open(f"data/nsefin/{n}.json")); t = next((x for x in z["q"] if x["d"] == d), None)
                if t and z.get("unit") == "lakh" and z.get("basis") == meta[n][0]: q = parse_xbrl.parse_by_total(b, d, t)
                if q: stats["by_total"] = stats.get("by_total", 0) + 1
            except Exception as e: log(f"second reading failed {n} {d}: {type(e).__name__} {str(e)[:100]}")
        if q is None:
            with LOCK: LATER.append((d, n, url, at, b))
        with LOCK:
            s = store[n]; s.setdefault("src", {}); s.setdefault("bad", {})
            if q is None:
                stats["parse_fail"] += 1; s["src"][d] = at; s["bad"][d] = TRY
                if shown[1] < 3:
                    shown[1] += 1
                    try:
                        import xml.etree.ElementTree as ET
                        names = sorted({parse_xbrl._local(e.tag) for e in ET.fromstring(b).iter()})
                        log(f"unparsed {n} {d}: {len(names)} element names, e.g. {names[:60]}")
                    except Exception: pass
                return
            q["d"] = d                                    # NSE's own quarter-end date
            s["q"] = [x for x in s.get("q", []) if x["d"] != d] + [q]
            s["src"][d] = at; s["bad"].pop(d, None)
            stats["ok"] += 1
            if shown[0] < 3: shown[0] += 1; log(f"sample {n} {d}: {json.dumps(q)[:600]}")
            if stats["ok"] % 200 == 0: flush()

    with ThreadPoolExecutor(WORKERS) as ex:
        list(ex.map(work, todo))
    # files with no figures for the quarter itself, only for the half year, nine months or year: oldest first, so that a quarter worked out here can serve the next
    for d, n, url, at, b in sorted(LATER, key=lambda x: (x[0], x[1])):
        s = store[n]; q = None
        try:
            z = json.load(open(f"data/nsefin/{n}.json")); t = next((x for x in z["q"] if x["d"] == d), None)
            if t and z.get("unit") == "lakh" and z.get("basis") == meta[n][0]: q = parse_xbrl.parse_from_ytd(b, d, {x["d"]: x for x in s.get("q", [])}, t)
        except Exception as e: log(f"year-to-date reading failed {n} {d}: {type(e).__name__} {str(e)[:100]}")
        if q:
            s["q"] = [x for x in s.get("q", []) if x["d"] != d] + [q]; s["bad"].pop(d, None)
            stats["from_ytd"] = stats.get("from_ytd", 0) + 1; stats["parse_fail"] -= 1; continue
        try: why = parse_xbrl.diagnose(b)
        except Exception as e: why = [f"{type(e).__name__} {str(e)[:150]}; starts {b[:80]!r}"]
        BAD.append(f"{n} {d} {url[-60:]}\n  " + "\n  ".join(why))
    flush()
    full = sum(1 for s in store.values() if len(s.get("q", [])) >= 5)
    log(f"XBRL results: {stats}; stocks with 5+ quarters stored: {full} of {len(store)}; {(time.time()-T0)/60:.0f} min")
    if BAD: open(f"{LOGD}/xbrl_bad.txt", "w").write("\n".join(BAD[:120]))
    open(f"{LOGD}/xbrl_log.txt", "w").write("\n".join(LOG[-400:]))


if __name__ == "__main__":
    main()
