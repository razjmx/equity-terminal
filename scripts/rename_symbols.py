"""Follows NSE symbol changes (TAJGVK became KRISHNAGVK on 17 Dec 2026), so that a stock does not stop updating under its old symbol.

Runs first in the evening job, before the combined files are opened (see jobs.py). Source: NSE's own list of changes, symbolchange.csv.
For every stock of our lists whose symbol has changed: its files get the new name, the old symbol is replaced inside all data files and lists, and Yahoo is asked for the new symbol from then on.
data/symbol_changes.json {old: {n: new, d: date}} lets the website send old links, watchlists and portfolios to the new symbol.
Nothing is changed when the list cannot be read or looks wrong. SYMFILE=<path> reads a local copy (tests)."""
import csv, datetime as dt, io, json, os, re, sys

LIST, LOG = "data/symbol_changes.json", "data/symbol_changes_log.txt"
UNI = ("data/universe_all.csv", "data/universe.csv", "data/universe_ext.csv")
FOLDERS = (("data/prices", ".csv"), ("data/stock", ".json"), ("data/co", ".json"), ("data/bars", ".json"))
URLS = ("https://nsearchives.nseindia.com/content/equities/symbolchange.csv", "https://archives.nseindia.com/content/equities/symbolchange.csv")
MAX = 15                       # more than this in one run is not normal: stop and look first
IST = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=5, minutes=30)
log = [f"Run (UTC): {dt.datetime.now(dt.timezone.utc):%Y-%m-%d %H:%M}"]


def read_list():
    p = os.environ.get("SYMFILE")
    if p: return open(p, encoding="utf-8", errors="replace").read()
    import requests
    for u in URLS:
        try:
            r = requests.get(u, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36", "Referer": "https://www.nseindia.com/"}, timeout=40)
            if r.status_code == 200 and r.text.count(",") > 500: return r.content.decode("utf-8", "replace")
            log.append(f"{u.split('/')[2]}: HTTP {r.status_code}")
        except Exception as e: log.append(f"{u.split('/')[2]}: {e!r}"[:160])
    return None


def parse(t):
    """-> [(date, old, new, company)], oldest first"""
    out = []
    for r in csv.reader(io.StringIO(t)):
        r = [x.strip() for x in r]
        if len(r) < 4: continue
        try: d = dt.datetime.strptime(r[-1].title(), "%d-%b-%Y").date()
        except ValueError: continue
        if r[-3] and r[-2] and r[-3] != r[-2]: out.append((d.isoformat(), r[-3], r[-2], ",".join(r[:-3])))
    return sorted(out)


def company(s, old):
    """NSE writes names in capitals or not; keep short all-capital words (GVK, TCI)"""
    s = re.sub(r"\s+", " ", s).strip()
    if not s: return old
    if s.upper() != s: return s
    keep = {w for w in re.findall(r"[A-Za-z&]+", old or "") if len(w) > 1 and w.isupper()}
    return " ".join(w if w in keep or not re.search(r"[AEIOU]", w) else w.capitalize() for w in s.split())


def symbols(p):
    with open(p, encoding="utf-8-sig", newline="") as f: return {r["symbol"]: r for r in csv.DictReader(f)}


def inside(todo, nm):
    """old symbol -> new symbol in every data file: whole JSON texts and whole CSV fields only, also with .NS behind it. nm: old company name -> new, whole JSON texts"""
    o = "|".join(re.escape(a) for a in sorted(todo, key=len, reverse=True))
    J, C = re.compile(rf'"({o})(\.NS)?"'), re.compile(rf'(?m)(^|,)({o})(\.NS)?(?=,|\r?$)'); n = 0
    for root, _, fs in os.walk("data"):
        for f in fs:
            p = f"{root}/{f}"
            if not f.endswith((".json", ".csv")) or p == LIST or (root == "data/prices"): continue
            try:
                with open(p, encoding="utf-8", newline="") as h: t = h.read()
            except UnicodeDecodeError: continue
            if not any(a in t for a in [*todo, *nm]): continue
            u = J.sub(lambda m: f'"{todo[m[1]]}{m[2] or ""}"', t) if f.endswith(".json") else C.sub(lambda m: f'{m[1]}{todo[m[2]]}{m[3] or ""}', t)
            if f.endswith(".json"):
                for a, b in nm.items(): u = u.replace(json.dumps(a, ensure_ascii=False), json.dumps(b, ensure_ascii=False))
            if u == t: continue
            if f.endswith(".json"): json.loads(u)
            with open(p, "w", encoding="utf-8", newline="") as h: h.write(u)
            n += 1
    return n


def files(todo):
    n = 0
    for a, b in todo.items():
        for folder, end in FOLDERS:
            x, y = f"{folder}/{a}{end}", f"{folder}/{b}{end}"
            if not os.path.exists(x): continue
            if os.path.exists(y): os.remove(x)            # another job has put the old file back: the new one is newer
            else: os.rename(x, y)
            n += 1
    return n


def names(ch):
    """new company names in the stock lists"""
    for p in UNI:
        if not os.path.exists(p): continue
        with open(p, encoding="utf-8-sig", newline="") as f: rd = csv.DictReader(f); H = rd.fieldnames; R = list(rd)
        if not any(r["symbol"] in ch for r in R): continue
        for r in R:
            if r["symbol"] in ch: r["company"] = company(ch[r["symbol"]], r["company"])
        with open(p, "w", encoding="utf-8", newline="") as f: w = csv.DictWriter(f, H, lineterminator="\n"); w.writeheader(); w.writerows(R)


def main():
    try: done = json.load(open(LIST))
    except Exception: done = {}
    have = symbols(UNI[0]); t = read_list(); rows = parse(t) if t else []
    if not rows: log.append("NSE's list could not be read: nothing changed"); return 0
    lo, today = (IST - dt.timedelta(days=400)).strftime("%Y-%m-%d"), f"{IST:%Y-%m-%d}"; todo, ch, when = {}, {}, {}
    for d, a, b, c in rows:
        if not lo <= d <= today: continue
        src = next((k for k, v in todo.items() if v == a), a if a in have else None)       # a symbol can change twice
        if not src or b in have: continue
        todo[src] = b; ch[b] = c; when[src] = d
    if len(todo) > MAX: log.append(f"{len(todo)} changes at once is not normal, nothing changed: {todo}"); return 1
    late = {a: v["n"] for a, v in done.items() if a not in have and any(os.path.exists(f"{f}/{a}{e}") for f, e in FOLDERS)}
    if late: log.append(f"old files put away again: {files(late)} ({', '.join(late)})")
    if not todo: log.append(f"{len(rows)} changes in NSE's list, none new for our stocks"); return 0
    nm = {have[a]["company"]: company(ch[b], have[a]["company"]) for a, b in todo.items() if a in have}
    k, m = files(todo), inside(todo, {a: b for a, b in nm.items() if a != b and len(a) > 8}); names({b: ch[b] for b in todo.values()})
    for v in done.values(): v["n"] = todo.get(v["n"], v["n"])
    for a, b in todo.items(): done[a] = {"n": b, "d": when[a]}; log.append(f"{a} -> {b} from {when[a]}")
    for a in [a for a, v in done.items() if a == v["n"]]: del done[a]
    json.dump(done, open(LIST, "w"), separators=(",", ":"), sort_keys=True); log.append(f"{k} files renamed, {m} files updated")
    return 0


if __name__ == "__main__":
    r = main(); print("\n".join(log)); open(LOG, "w").write("\n".join(log) + "\n"); sys.exit(r)
