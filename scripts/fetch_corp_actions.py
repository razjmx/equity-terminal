"""Splits and bonus issues for every stock, from NSE's corporate-actions record -> data/corp_actions.json
{ "SYM": {"at": "2026-12-18", "a": [{"d": "2025-06-26", "f": 2.0, "t": "bonus", "s": "Bonus 1:1"}, ...]} }
f = how many new shares one old share became (2.0 for a 1:1 bonus or a 1:2 split, 0.2 for a 1:5 consolidation).
The CAN SLIM job uses this to restate older EPS to today's share count. Resumable: a stock fetched in the last 25 days is skipped, and the job stops by itself
after BUDGET_MIN minutes so the commit step still runs. ONLY=SYM1,SYM2 tests a few stocks. Writes data/probe/corp_actions_log.txt with the first raw records so the parser can be checked."""
import csv, json, os, re, sys, time, datetime as dt, threading
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ttm_eps

OUT, LOGF = "data/corp_actions.json", "data/probe/corp_actions_log.txt"
os.makedirs("data/probe", exist_ok=True)
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
BUDGET = float(os.environ.get("BUDGET_MIN", "200")) * 60
ONLY = [x.strip().upper() for x in (os.environ.get("ONLY") or "").split(",") if x.strip()]
T0 = time.time(); LOG = []; LOCK = threading.RLock(); LOCAL = threading.local()
ST = {"ok": 0, "with_actions": 0, "fail": 0, "fresh": 0, "late": 0}
SAMPLES = []

def log(*a):
    s = " ".join(str(x) for x in a); print(s, flush=True)
    with LOCK: LOG.append(s)

def session():
    from curl_cffi import requests
    S = requests.Session(impersonate="chrome124")
    S.headers.update({"User-Agent": UA, "Accept": "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9",
                      "Referer": "https://www.nseindia.com/companies-listing/corporate-filings-actions"})
    for u in ("https://www.nseindia.com/", "https://www.nseindia.com/companies-listing/corporate-filings-actions"):
        try: S.get(u, timeout=25)
        except Exception: pass
        time.sleep(0.8)
    return S

def sess():
    if not hasattr(LOCAL, "s"): LOCAL.s = session()
    return LOCAL.s

def d8(s):
    for fmt in ("%d-%b-%Y", "%d-%m-%Y", "%Y-%m-%d"):
        try: return dt.datetime.strptime(str(s).strip()[:11], fmt).date()
        except Exception: pass
    return None

NUM = r"([\d]+(?:\.\d+)?)"
def parse(subject):
    """-> (type, factor) or None. Only changes in the number of shares count: splits, bonus issues, consolidations.
    One record can hold both ("Bonus 1:1/Face Value Split From Rs 10 To Rs 2"): the factors multiply (2 x 5 = 10)."""
    t = re.sub(r"\s+", " ", subject or "").strip()
    low = t.lower(); f = 1.0; kinds = []
    if "bonus" in low and "debenture" not in low:
        m = re.search(r"bonus[^0-9]*" + NUM + r"\s*:\s*" + NUM, low)        # Bonus a:b = a new shares for every b held
        if m and float(m.group(2)) > 0: f *= (float(m.group(1)) + float(m.group(2))) / float(m.group(2)); kinds.append("bonus")
    if re.search(r"split|sub-?division|consolidation", low):
        m = re.search(r"from\s*(?:rs\.?|re\.?|inr)?\s*" + NUM + r".{0,20}?to\s*(?:rs\.?|re\.?|inr)?\s*" + NUM, low)
        if m and float(m.group(2)) > 0 and abs(float(m.group(1)) / float(m.group(2)) - 1) > 1e-6:
            f *= float(m.group(1)) / float(m.group(2)); kinds.append("consolidation" if float(m.group(1)) < float(m.group(2)) else "split")   # face value 10 -> 2 gives 5 shares for one
    if not kinds or abs(f - 1) < 1e-6: return None
    return "+".join(kinds), f

def fetch(sym, today):
    from urllib.parse import quote
    url = (f"https://www.nseindia.com/api/corporates-corporateActions?index=equities&symbol={quote(sym, safe='')}"
           f"&from_date=01-01-2016&to_date={today:%d-%m-%Y}")
    for t in range(3):
        try:
            r = sess().get(url, timeout=40)
            if r.status_code == 200:
                j = r.json()
                if isinstance(j, dict): j = j.get("data") or j.get("rows") or []
                if isinstance(j, list): return j
            elif r.status_code in (401, 403):
                LOCAL.s = session()
        except Exception as e:
            with LOCK:
                if len(SAMPLES) < 4: SAMPLES.append(f"  {sym}: {type(e).__name__}: {str(e)[:120]}")
        time.sleep(2 + 2 * t)
    return None

def gaps(sym):
    """[(day, N)]: days since 2021 on which the price opened at 1/N of the last close (within 2%), stayed there, and the number of shares traded rose by at least N/2.
    That is a split or bonus the price history was not adjusted for. A demerger or a crash does not multiply the volume by the same whole number."""
    try: R = [(r["Date"][:10], float(r["Open"]), float(r["Close"]), float(r["Volume"])) for r in csv.DictReader(open(f"data/prices/{sym}.csv", newline="")) if r["Close"] and r["Open"]]
    except Exception: return []
    out = []; med = lambda v: sorted(v)[len(v) // 2]
    for i in range(1, len(R)):
        a, b = R[i - 1], R[i]
        if b[0] < "2021" or not (a[2] > 0 and b[1] > 0) or a[2] / b[1] < 1.9: continue
        n = round(a[2] / b[1]); before, after = R[max(0, i - 10):i], R[i:i + 10]
        if n not in (2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 50, 100) or abs(a[2] / b[1] / n - 1) > 0.02 or len(before) < 5: continue
        if max(x[2] for x in after) > 0.7 * a[2]: continue
        if med([x[3] for x in after]) < n / 2 * max(1, med([x[3] for x in before])): continue
        out.append((b[0], float(n)))
    return out

def steady(sym, d, n):
    """True when the company's own filings show the share count did not rise by about n around day d (Kesoram's cement demerger fell to exactly 1/20th)"""
    try: q = [(x["d"], (x.get("own") or x.get("pat") or 0) / x["eps"]) for x in ttm_eps.quarters(sym) if x["eps"]]
    except Exception: return False
    a, b = [v for k, v in q if k < d and v > 0][-3:], [v for k, v in q if k >= d and v > 0][:3]
    return len(a) >= 2 and len(b) >= 2 and sorted(b)[len(b) // 2] / sorted(a)[(len(a) - 1) // 2] < 0.6 * n

def missing(sym, acts):
    """gaps with no split or bonus on record within 45 days, unless the filings show it was something else"""
    return [(d, n) for d, n in gaps(sym) if not steady(sym, d, n) and not any(abs((dt.date.fromisoformat(x["d"]) - dt.date.fromisoformat(d)).days) <= 45 for x in acts)]

def main():
    today = dt.date.today()
    syms = [r["symbol"] for r in csv.DictReader(open("data/universe.csv", newline="", encoding="utf-8-sig"))]
    if os.path.exists("data/universe_all.csv"):
        seen = set(syms); syms += [r["symbol"] for r in csv.DictReader(open("data/universe_all.csv", newline="", encoding="utf-8-sig")) if r["symbol"] not in seen]
    if ONLY: syms = ONLY
    try: DB = json.load(open(OUT))
    except Exception: DB = {}
    def fresh(s):
        a = (DB.get(s) or {}).get("at")
        return bool(a) and (today - dt.date.fromisoformat(a)).days < 25
    unexplained = {s for s in syms if missing(s, (DB.get(s) or {}).get("a", []))}      # asked again at once: the record may have come late
    todo = [s for s in syms if s in unexplained or not fresh(s)]
    ST["fresh"] = len(syms) - len(todo)
    log(f"{len(syms)} stocks, {len(todo)} to fetch, budget {BUDGET/60:.0f} min")
    def one(s):
        if time.time() - T0 > BUDGET: ST["late"] += 1; return
        j = fetch(s, today); time.sleep(0.3)
        if j is None: ST["fail"] += 1; return
        acts = []
        for x in j:
            subj = x.get("subject") or x.get("purpose") or ""
            p = parse(subj); ex = d8(x.get("exDate") or x.get("exdate") or "")
            if len(SAMPLES) < 12 and re.search(r"bonus|split|sub-?division|consolidation", subj, re.I):
                with LOCK: SAMPLES.append(f"  {s}: subject={subj!r} exDate={x.get('exDate')!r} -> {p} {ex}")
            if p and ex: acts.append({"d": ex.isoformat(), "f": round(p[1], 6), "t": p[0], "s": subj.strip()[:200]})
        for d, n in missing(s, acts):
            near = [(x.get("subject") or x.get("purpose") or "").strip()[:150] for x in j if (e := d8(x.get("exDate") or x.get("exdate") or "")) and abs((e - dt.date.fromisoformat(d)).days) <= 45]
            log(f"  {s}: price fell to 1/{n:g} on {d} with the volume up to match, and NSE's record has no split or bonus we can read. Record near that day: {near or 'nothing'}. Added from the price.")
            acts.append({"d": d, "f": n, "t": "split", "s": "Worked out from price and volume; not in NSE's record", "x": 1})
        acts.sort(key=lambda a: a["d"])
        with LOCK:
            DB[s] = {"at": today.isoformat(), "a": acts}; ST["ok"] += 1
            if acts: ST["with_actions"] += 1
            if ST["ok"] % 100 == 0:
                json.dump(DB, open(OUT, "w"), separators=(",", ":")); print(f"{ST['ok']} fetched", flush=True)
    with ThreadPoolExecutor(max_workers=3) as ex:
        list(ex.map(one, todo))
    json.dump(DB, open(OUT, "w"), separators=(",", ":"))
    log(f"corporate actions: {ST}; stocks in file: {len(DB)}; {(time.time()-T0)/60:.0f} min")
    log("first records seen:"); LOG.extend(SAMPLES)
    open(LOGF, "w").write("\n".join(LOG[-300:]) + "\n")

if __name__ == "__main__":
    main()
