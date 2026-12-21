"""Splits and bonus issues for every stock, from NSE's corporate-actions record -> data/corp_actions.json
{ "SYM": {"at": "2026-12-18", "a": [{"d": "2025-06-26", "f": 2.0, "t": "bonus", "s": "Bonus 1:1"}, ...]} }
f = how many new shares one old share became (2.0 for a 1:1 bonus or a 1:2 split, 0.2 for a 1:5 consolidation).
The CAN SLIM job uses this to restate older EPS to today's share count. Resumable: a stock fetched in the last 25 days is skipped, and the job stops by itself
after BUDGET_MIN minutes so the commit step still runs. ONLY=SYM1,SYM2 tests a few stocks. Writes data/probe/corp_actions_log.txt with the first raw records so the parser can be checked."""
import csv, json, os, re, time, datetime as dt, threading
from concurrent.futures import ThreadPoolExecutor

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
    todo = [s for s in syms if not fresh(s)]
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
