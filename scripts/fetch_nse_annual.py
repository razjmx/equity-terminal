"""Annual results from NSE: the audited annual filing (XBRL) of every stock, read with parse_xbrl.py (annual mode) and stored in data/nsefin_a/SYMBOL.json
in the same shape as the quarterly files (q = list of years, amounts in Rs lakh).
For each stock it asks NSE's Financial Results listing for the Annual filings, downloads the newest ones (consolidated if the company files it, else standalone)
and keeps the latest 6 financial years. A stock fetched in the last ANNUAL_REFRESH_DAYS days (default 20) is skipped, so a run that stops on its time budget is
simply run again; annual results change mostly in April to June. Set ANNUAL_BUDGET_MIN for the time budget (default 150), ANNUAL_ONLY=SYM1,SYM2 to test a few.
NSE's listing field names are not confirmed, so the script finds the XBRL link and the consolidated flag by their values, and logs the shape of the first answers
in data/probe/annual_log.txt."""
import csv, json, os, re, sys, time, datetime as dt, threading
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import parse_xbrl

OUT, LOGD = "data/nsefin_a", "data/probe"
os.makedirs(OUT, exist_ok=True); os.makedirs(LOGD, exist_ok=True)
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
BUDGET = float(os.environ.get("ANNUAL_BUDGET_MIN", "150")) * 60
WORKERS = int(os.environ.get("ANNUAL_WORKERS", "3"))
REFRESH_DAYS = float(os.environ.get("ANNUAL_REFRESH_DAYS", "20"))
KEEP_YEARS, MAX_FILES = 6, 9          # newest annual filings looked at per stock (a year can be filed more than once, or as both bases)
HOSTS = ("www.nseindia.com", "www.nseindia.in")
T0 = time.time()
LOG = []; LOCK = threading.RLock(); LOCAL = threading.local()
PV = 2      # parser version: filings marked unreadable by an older parser are tried again
STATS = {"stocks": 0, "ok": 0, "no_listing": 0, "no_xbrl": 0, "parse_fail": 0, "net_fail": 0, "skipped_time": 0, "skipped_fresh": 0}


def log(*a):
    s = " ".join(str(x) for x in a); print(s, flush=True)
    with LOCK: LOG.append(s)


def session(host=HOSTS[0]):
    from curl_cffi import requests
    S = requests.Session(impersonate="chrome124")
    S.headers.update({"User-Agent": UA, "Accept": "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9",
                      "Referer": f"https://{host}/companies-listing/corporate-filings-financial-results"})
    for u in (f"https://{host}/", f"https://{host}/companies-listing/corporate-filings-financial-results"):
        try: S.get(u, timeout=25)
        except Exception: pass
        time.sleep(0.6)
    return S


def sess():
    if not hasattr(LOCAL, "s"): LOCAL.s = session()
    return LOCAL.s


def get(url, tries=3, binary=False):
    for t in range(tries):
        try:
            r = sess().get(url, timeout=60)
            if r.status_code == 200: return r.content if binary else r
            if r.status_code in (404,): return None
        except Exception: pass
        time.sleep(2 + 2 * t)
        if t == 1:
            try: LOCAL.s = session()
            except Exception: pass
    return None


def outline(o, d=0, maxd=3):
    if d > maxd: return "…"
    if isinstance(o, dict): return {k: outline(v, d + 1, maxd) for k, v in list(o.items())[:45]}
    if isinstance(o, list): return [f"list[{len(o)}]", outline(o[0], d + 1, maxd)] if o else []
    return str(o)[:90]


def listing(sym):
    """annual filings NSE lists for the stock: list of dicts"""
    q = requests_quote(sym)
    for host in HOSTS:
        for url in (f"https://{host}/api/corporates-financial-results?index=equities&symbol={q}&period=Annual",
                    f"https://{host}/api/corporates-financial-results?index=equities&symbol={q}&period=Annual&issuer="):
            r = get(url, tries=2)
            if r is None: continue
            try: j = r.json()
            except Exception: continue
            if isinstance(j, dict): j = j.get("data") or j.get("rows") or j.get("results") or []
            if isinstance(j, list) and j: return j
    return []


def requests_quote(s):
    from urllib.parse import quote
    return quote(s, safe="")


def xml_url(row):
    """the XBRL link in a listing row, found by its value"""
    for k, v in row.items():
        if isinstance(v, str) and re.search(r"https?://\S+\.xml", v, re.I): return re.search(r"https?://\S+\.xml", v, re.I).group(0)
    for k, v in row.items():
        if isinstance(v, str) and "xbrl" in k.lower() and v.strip().startswith("http"): return v.strip()
    return None


def is_cons(row):
    """True / False if the row says consolidated or standalone, else None (the file itself will say)"""
    for k, v in row.items():
        if isinstance(v, str) and k.lower() in ("consolidated", "re_cons", "reconsolidated", "gfrconsolidated", "consolidatedstandalone", "type"):
            t = v.strip().lower()
            if t.startswith("cons"): return True
            if t.startswith("stand") or t.startswith("non"): return False
    for k, v in row.items():
        if isinstance(v, str) and v.strip().lower() in ("consolidated", "standalone"): return v.strip().lower() == "consolidated"
    return None


def filed_at(row):
    """filing time of a listing row as an ISO string (sortable), or '' when the row has no time"""
    for k, v in row.items():
        if isinstance(v, str) and re.search(r"(filing|broadcast|time|sys|date)", k, re.I):
            t = v.strip()
            for fmt in ("%d-%b-%Y %H:%M:%S", "%d-%b-%Y %H:%M", "%d-%b-%Y", "%d %b %Y", "%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d"):
                try: return dt.datetime.strptime(t, fmt).isoformat()
                except Exception: pass
    return ""


def load(name):
    try: return json.load(open(f"{OUT}/{name}.json"))
    except Exception: return None


def do_symbol(sym, shown):
    name = sym.replace("&", "_")
    old = load(name)
    if old and old.get("at"):
        try:
            if (dt.datetime.utcnow() - dt.datetime.fromisoformat(old["at"])).total_seconds() < REFRESH_DAYS * 86400:
                STATS["skipped_fresh"] += 1; return
        except Exception: pass
    if time.time() - T0 > BUDGET: STATS["skipped_time"] += 1; return
    STATS["stocks"] += 1
    rows = listing(sym)
    if shown[0] < 2:
        shown[0] += 1; log(f"--- {sym} listing outline:", json.dumps(outline(rows), ensure_ascii=False)[:3000])
    if not rows:
        STATS["no_listing"] += 1; return
    items = []
    for r in rows:
        u = xml_url(r)
        if u: items.append((u, is_cons(r), filed_at(r)))
    if not items:
        STATS["no_xbrl"] += 1
        if shown[1] < 3: shown[1] += 1; log(f"{sym}: listing rows have no XBRL link; first row keys {list(rows[0].keys())[:30]}")
        return
    items.sort(key=lambda x: x[2], reverse=True)       # newest filing first
    have = (old or {}).get("src", {})
    years = {}
    n_dl = 0
    for u, cons, at in items[:MAX_FILES * 2]:
        if n_dl >= MAX_FILES: break
        if time.time() - T0 > BUDGET: STATS["skipped_time"] += 1; return
        if u in have and old:
            hv = have[u]
            if not (isinstance(hv, dict) and hv.get("bad") and hv.get("v") != PV): continue
        b = get(u, tries=3, binary=True); n_dl += 1
        time.sleep(0.25)
        if not b or not (b[:200].lstrip().startswith(b"<?xml") or b"xbrl" in b[:3000].lower()):
            STATS["net_fail"] += 1; continue
        try: q = parse_xbrl.parse(b, annual=True)
        except Exception as e:
            q = None
        if not q:
            STATS["parse_fail"] += 1
            if shown[2] < 4:
                shown[2] += 1
                try:
                    log(f"unparsed annual {sym} {u[-60:]}:")
                    for ln in parse_xbrl.diagnose(b): log(ln)
                    os.makedirs(LOGD, exist_ok=True)
                    open(f"{LOGD}/annual_fail_{sym}_{shown[2]}.xml", "wb").write(b[:600000])    # kept so the layout can be read and the parser fixed
                except Exception as e2: log(f"  diagnose failed: {type(e2).__name__} {str(e2)[:80]}")
            have[u] = {"bad": 1, "v": PV}; continue
        basis = q.pop("nature", None) or ("consolidated" if cons else "standalone" if cons is False else None)
        years.setdefault(basis or "unknown", {})[q["d"]] = (q, u, at)
        if shown[3] < 2: shown[3] += 1; log(f"sample annual {sym} {q['d']} {basis}: {json.dumps(q)[:500]}")
    # merge with what is stored
    store = {"consolidated": {}, "standalone": {}, "unknown": {}}
    if old:
        for b0, lst in (old.get("all") or {}).items():
            for q in lst: store.setdefault(b0, {})[q["d"]] = (q, "", "")
    for b0, dd in years.items():
        for d, v in dd.items():
            if d not in store[b0] or v[2] >= store[b0][d][2]: store[b0][d] = v
    basis = "consolidated" if len(store["consolidated"]) >= 2 else "standalone" if store["standalone"] else "consolidated" if store["consolidated"] else "unknown"
    pick = store[basis]
    if not pick: STATS["parse_fail"] += 0; return
    qs = [pick[d][0] for d in sorted(pick)][-KEEP_YEARS:]
    out = {"symbol": sym, "basis": basis, "unit": "lakh", "at": dt.datetime.utcnow().isoformat(timespec="seconds"), "q": qs,
           "src": {**have, **{u: 1 for dd in years.values() for (_, u, _) in dd.values()}},
           "all": {b0: [v[0] for _, v in sorted(dd.items())][-KEEP_YEARS:] for b0, dd in store.items() if dd}}
    json.dump(out, open(f"{OUT}/{name}.json", "w"), ensure_ascii=False, separators=(",", ":"))
    STATS["ok"] += 1


def symbols():
    only = [x.strip() for x in os.environ.get("ANNUAL_ONLY", "").split(",") if x.strip()]
    if only: return only
    names = []
    for p in ("data/universe.csv", __import__("uni").PATH):                 # the top 750 first, then the rest
        try:
            for r in csv.DictReader(open(p, newline="", encoding="utf-8-sig")):
                s = (r.get("symbol") or "").strip()
                if s: names.append(s)
        except Exception as e: log("universe list failed", p, type(e).__name__)
    return list(dict.fromkeys(names))


def main():
    names = symbols()
    log(f"symbols: {len(names)}, budget {BUDGET/60:.0f} min, refresh after {REFRESH_DAYS:g} days")
    shown = [0, 0, 0, 0]
    done = [0]
    def work(s):
        try: do_symbol(s, shown)
        except Exception as e: log(f"{s}: {type(e).__name__} {str(e)[:100]}")
        done[0] += 1
        if done[0] % 200 == 0: log(f"... {done[0]} of {len(names)}, {STATS}")
    with ThreadPoolExecutor(WORKERS) as ex: list(ex.map(work, names))
    n = len([f for f in os.listdir(OUT) if f.endswith(".json")])
    log(f"annual results: {STATS}; files in {OUT}: {n}; {(time.time()-T0)/60:.0f} min")
    open(f"{LOGD}/annual_log.txt", "w").write("\n".join(LOG[-400:]))


if __name__ == "__main__":
    main()
