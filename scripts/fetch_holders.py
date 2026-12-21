"""Named shareholders (holders above 1%) for the last quarters, from the NSE shareholding filings we already link to.
Writes data/holders/SYM.json = {"fetched":date, "q":[{"d":"2026-09-30","h":[[name, cat, shares, pct], ...]}, ...]}
cat: P promoter, F foreign investor, M mutual fund, I insurer, A AIF, O other institution, N individual or company
Usage: python scripts/fetch_holders.py [SYMBOL ...]     env NQ=5 quarters, LIMIT=n, ALL=1 for every stock with a shareholding file"""
import json, os, re, sys, time, datetime as dt, xml.etree.ElementTree as ET
try:
    from curl_cffi import requests; IMP = {"impersonate": "chrome124"}
except Exception:
    import requests; IMP = {}
NQ = int(os.environ.get("NQ", "6")); LIMIT = int(os.environ.get("LIMIT", "0"))
OUT = "data/holders"; os.makedirs(OUT, exist_ok=True); os.makedirs("data/probe", exist_ok=True)
PCT = "ShareholdingAsAPercentageOfTotalNumberOfShares"
T = lambda e: e.tag.split("}")[-1]
def session():
    s = requests.Session(**IMP)
    s.headers.update({"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "Referer": "https://www.nseindia.com/"})
    try: s.get("https://www.nseindia.com/", timeout=25)
    except Exception: pass
    return s
def num(x):
    try: return float(str(x).replace(",", ""))
    except Exception: return None
def cat_of(key, promoter):
    if promoter: return "P"
    k = key.lower()
    if "mutualfund" in k: return "M"
    if "foreign" in k: return "F"
    if "insurance" in k: return "I"
    if "alternativeinvestment" in k: return "A"
    if "individual" in k or "bodiescorporate" in k or "othernoninstitution" in k or "trust" in k: return "N"
    return "O"
def parse(content, prom_pct):
    root = ET.fromstring(content)
    ctx = {}
    for c in root.iter():
        if T(c) == "context":
            ctx[c.get("id")] = {(m.text or "").strip().split(":")[-1] for m in c.iter() if T(m) == "explicitMember"}
    facts = {}
    for f in root.iter():
        r = f.get("contextRef")
        if r and (f.text or "").strip(): facts.setdefault(r, []).append((T(f), f.text.strip()))
    byname = {}
    for r, fs in facts.items():
        d = dict(fs)
        if "NameOfTheShareholder" in d and r.startswith("D_"):
            byname[r[2:]] = (d["NameOfTheShareholder"].strip(), "TypeOfPromoterShareholding" in d)
    members = {}
    for r, ms in ctx.items():
        for m in ms: members.setdefault(m, []).append(r)
    rows = []
    for key, (name, promoter) in byname.items():
        pct = shares = None
        for r in [key] + members.get(key, []):      # NSE files the numbers under the same id without the D_ prefix
            for tag, v in facts.get(r, []):
                if tag == PCT and pct is None: pct = num(v)
                elif shares is None and re.search(r"NumberOfFullyPaidUpEquityShares|NumberOfSharesHeld", tag) and not re.search(r"Dilut|Locked|Pledg|Encumb", tag): shares = num(v)
        rows.append([name, cat_of(key, promoter), shares, pct])
    got = [r[3] for r in rows if r[3] is not None]
    k = 1
    if got:
        pp = sum(r[3] for r in rows if r[1] == "P" and r[3] is not None)
        if prom_pct is not None and pp: k = 100 if abs(pp * 100 - prom_pct) <= abs(pp - prom_pct) else 1
        else: k = 100 if max(got) <= 1.0 and sum(got) <= 1.05 else 1
    for r in rows:
        if r[3] is not None: r[3] = round(r[3] * k, 3)
    return [r for r in rows if r[3] is not None and r[3] >= 0.9], k, len(rows), len(got)      # named holders with about 1% or more; group companies at 0.00% and unparsed rows are dropped
syms = sys.argv[1:]
if not syms:
    syms = sorted(f[:-5] for f in os.listdir("data/shareholding") if f.endswith(".json"))
    if LIMIT: syms = syms[:LIMIT]
s = session(); log = []; ok = skipped = bad = 0; today = dt.date.today().isoformat()
for i, sym in enumerate(syms):
    try: allq = json.load(open(f"data/shareholding/{sym}.json"))["quarters"]
    except Exception: continue
    qe = [q for q in allq if re.search(r"-(03-31|06-30|09-30|12-31)$", q["date"])]
    qs = qe[-NQ:]
    if qe: qs += [q for q in allq if q["date"] > qe[-1]["date"]]      # newer filings after the last quarter-end, so nothing recent is missed
    else: qs = allq[-NQ:]
    try:
        oj = json.load(open(f"{OUT}/{sym}.json")); old = {q["d"]: q for q in oj.get("q", [])} if oj.get("v") == 2 else {}      # files from the first version carried group-company noise, so they are rebuilt
    except Exception: old = {}
    arr = []
    for q in qs:
        if q["date"] in old: arr.append(old[q["date"]]); continue
        if not q.get("xbrl"): continue
        try:
            r = s.get(q["xbrl"], timeout=60, headers={"Accept": "*/*"})
            if r.status_code in (401, 403): s = session(); r = s.get(q["xbrl"], timeout=60, headers={"Accept": "*/*"})
            if r.status_code != 200: log.append(f"{sym} {q['date']}: HTTP {r.status_code}"); bad += 1; continue
            h, k, nn, ng = parse(r.content, q.get("promoter"))
            if nn and not ng: log.append(f"{sym} {q['date']}: {nn} names found but no numbers read")
            arr.append({"d": q["date"], "h": h})
            if len(log) < 6 and sym in ("VOEPL", "HDFCBANK"): log.append(f"{sym} {q['date']}: {len(h)} holders, scale x{k}, first: {h[:3]}")
        except Exception as e:
            log.append(f"{sym} {q['date']}: {e!r}"); bad += 1
        time.sleep(0.4)
    if arr:
        json.dump({"v": 2, "fetched": today, "q": arr}, open(f"{OUT}/{sym}.json", "w"), separators=(",", ":"), ensure_ascii=False); ok += 1
    if (i + 1) % 25 == 0:
        open("data/probe/holders_log.txt", "w").write(f"in progress: {i+1}/{len(syms)} saved {ok} problems {bad}\n" + "\n".join(log[:200]))
open("data/probe/holders_log.txt", "w").write(f"done: {len(syms)} stocks, saved {ok}, problems {bad}\n" + "\n".join(log[:200]))
print(open("data/probe/holders_log.txt").read()[:1500])


def build_summary():
    """data/holders_summary.json: for every stock the institutions named in its latest filing against the filing before it."""
    def norm(n): return re.sub(r"\s+", " ", re.sub(r"[^A-Z0-9 ]+", " ", re.sub(r"\bPRIVATE\b", "PVT", re.sub(r"\bLIMITED\b", "LTD", n.upper())))).strip()
    rows = []; latest = ""
    for f in sorted(os.listdir(OUT)):
        if not f.endswith(".json"): continue
        try: qs = json.load(open(f"{OUT}/{f}"))["q"]
        except Exception: continue
        qs = [x for x in qs if any(h[3] is not None for h in x.get("h") or [])]
        qe = [x for x in qs if re.search(r"-(03-31|06-30|09-30|12-31)$", x["d"])]
        if len(qe) >= 2: qs = qe            # compare quarter-end with quarter-end, the same basis for every stock
        if not qs: continue
        L = qs[-1]; P = qs[-2] if len(qs) > 1 else None; sym = f[:-5]
        cur, prev = {}, {}
        for h in L["h"]:
            if h[1] in "FMIAO" and h[3] is not None: cur[(h[1], norm(h[0]))] = (h[0], h[3])
        if P:
            for h in P["h"]:
                if h[1] in "FMIAO" and h[3] is not None: prev[(h[1], norm(h[0]))] = (h[0], h[3])
        for k in set(cur) | set(prev):
            nm = (cur.get(k) or prev.get(k))[0]
            rows.append([sym, nm, k[0], prev[k][1] if k in prev else None, cur[k][1] if k in cur else None, L["d"], P["d"] if P else None])
        latest = max(latest, L["d"])
    json.dump({"at": dt.datetime.utcnow().strftime("%Y-%m-%d %H:%M"), "latest": latest, "rows": rows}, open("data/holders_summary.json", "w"), separators=(",", ":"), ensure_ascii=False)
    print("summary rows", len(rows))
build_summary()
