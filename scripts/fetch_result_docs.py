"""Documents that go with each quarterly result, from NSE's announcements list: the result itself, press release, presentation, call transcript and recording. Only links are kept; no document is downloaded.
Writes data/results/docs/YYYY-MM.json {"q", "s": {SYM: {"r": when the result was announced, "d": [[kind, date, link]]}}} for each quarter, data/results/docs/state.json and data/results/docs_log.txt.
kind: R result, N press release, P presentation, T transcript, A recording. DAYS = how far back a first run goes (110)."""
import collections, datetime as dt, glob, json, os, re, time
try:
    from curl_cffi import requests; IMP = {"impersonate": "chrome"}
except Exception:
    import requests; IMP = {}

OUT = "data/results/docs"; NSE = "https://www.nseindia.com"; PAGE = NSE + "/companies-listing/corporate-filings-announcements"
H = {"Accept": "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9", "Referer": PAGE}
LOG = []
RULES = 2                 # raise when the sorting of documents changes: the last DAYS are then read afresh
RES = re.compile(r"financial results?|(?:un-?)?audited (?:standalone|consolidated|financial)|results? for the (?:quarter|period|half|nine|year)|quarterly results?", re.I)
NO = re.compile(r"intimation|newspaper|publication|schedule|trading window|notice of|will be held|to be held|clarification|prior intimation|re-?schedul|advertisement", re.I)
MON = {m: i + 1 for i, m in enumerate("jan feb mar apr may jun jul aug sep oct nov dec".split())}
LAST = {3: 31, 6: 30, 9: 30, 12: 31}


def kind(desc, text):
    """R, N, P, T, A, B (a board meeting outcome that does not say what it is about) or None"""
    t = f"{desc} {text}"
    if re.search(r"newspaper|shareholders? meeting|non-?submission|closure of", desc, re.I): return None
    if re.search(r"transcript", t, re.I): return "T"
    if re.search(r"(?:audio|video|call)[\w\s/-]{0,25}record|recording|\baudio\b", t, re.I): return "A"
    if NO.search(text) or re.search(r"intimation|newspaper|trading window", desc, re.I): return None
    if re.search(r"presentation", t, re.I): return "P"
    if re.search(r"press release|media release", t, re.I): return "N"
    if re.search(r"outcome of board|financial results?|integrated filing", desc, re.I) and (RES.search(text) or re.search(r"financial result|integrated filing.{0,4}financial", desc, re.I)): return "R"
    if re.search(r"outcome of board", desc, re.I): return "B"
    return None


def quarter(day, text=""):
    """the quarter a result announced on this day is for: the one named in the text, else the last one that had ended 5 days earlier"""
    m = re.search(r"(?:ended|ending)(?: on)?[^.;]{0,25}?(?:(\d{1,2})(?:st|nd|rd|th)?[\s,-]+)?(mar|jun|sep|dec)\w*[\s,-]+(?:\d{1,2}(?:st|nd|rd|th)?[\s,]+)?(20\d\d)", text, re.I) or re.search(r"(?:ended|ending)[^.;]{0,12}?\d{1,2}[./-](\d{1,2})[./-](20\d\d)", text, re.I)
    if m:
        g = m.groups(); y = int(g[-1]); mo = MON[g[1][:3].lower()] if len(g) == 3 else int(g[0])
        if mo in LAST:
            e = dt.date(y, mo, LAST[mo])
            if 0 < (day - e).days < 200: return e
    d = day - dt.timedelta(days=5); y, mo = d.year, (d.month - 1) // 3 * 3
    return dt.date(y, mo, LAST[mo]) if mo else dt.date(y - 1, 12, 31)


def sort_docs(items, known):
    """items: (symbol, date-time, kind, text, url), known: {symbol: {quarter: first filing time}} -> {quarter: {symbol: {"r", "d"}}}"""
    Q = collections.defaultdict(dict); res = collections.defaultdict(dict)
    for s, L in known.items():
        for q, a in L.items(): res[s][q] = a
    for s, w, k, text, url in sorted(items):
        if k != "R": continue
        e = quarter(dt.date.fromisoformat(w[:10]), text).isoformat(); o = Q[e].setdefault(s, {"d": []})
        if "r" not in o: o["r"] = w; res[s][e] = min(w, res[s].get(e, "9"))
        if len([1 for z in o["d"] if z[0] == "R"]) < 2: o["d"].append(["R", w[:10], url])
    for s, w, k, text, url in sorted(items):                              # no announcement that names the results: the board meeting outcome of the day before, or the same day as, the filing
        if k != "B": continue
        for e, a in known.get(s, {}).items():
            gap = (dt.date.fromisoformat(a[:10]) - dt.date.fromisoformat(w[:10])).days
            if 0 <= gap <= 1 and w <= a and "r" not in Q[e].get(s, {}): o = Q[e].setdefault(s, {"d": []}); o["r"] = w; o["d"].append(["R", w[:10], url]); res[s][e] = min(w, res[s].get(e, "9"))
    for s, w, k, text, url in sorted(items):
        if k in "RB": continue
        day = dt.date.fromisoformat(w[:10]); best = None
        for e, a in res[s].items():
            gap = (day - dt.date.fromisoformat(a[:10])).days
            if -1 <= gap <= (40 if k in "TA" else 7) and (best is None or gap < best[0]): best = (gap, e)
        if not best: continue
        o = Q[best[1]].setdefault(s, {"d": []})
        if len([1 for z in o["d"] if z[0] == k]) < 2: o["d"].append([k, w[:10], url])
    return Q


def main():
    os.makedirs(OUT, exist_ok=True); S = requests.Session(**IMP); S.headers.update(H); now = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=5, minutes=30)
    def warm():
        for u in (NSE + "/", PAGE):
            try: S.get(u, timeout=25)
            except Exception: pass
            time.sleep(1)
    def api(u):
        why = ""
        for i in range(3):
            try:
                r = S.get(u, timeout=60); why = f"HTTP {r.status_code}"
                if r.status_code == 200: return r.json()
            except Exception as e: why = repr(e)[:80]
            time.sleep(2 + 2 * i); warm()
        LOG.append(f"no answer: {u[-60:]} {why}"); return None
    try: st = json.load(open(f"{OUT}/state.json")); last = st["to"] if st.get("rules") == RULES else None
    except Exception: last = None
    start = dt.date.fromisoformat(last) - dt.timedelta(days=3) if last else now.date() - dt.timedelta(days=int(os.environ.get("DAYS", "110")))
    warm(); items, total, fails, seen, b = [], 0, 0, collections.Counter(), now.date()
    while b >= start:
        a = max(start, b - dt.timedelta(days=4)); j = api(f"{NSE}/api/corporate-announcements?index=equities&from_date={a:%d-%m-%Y}&to_date={b:%d-%m-%Y}"); L = j if isinstance(j, list) else (j or {}).get("data") or []
        fails += j is None; total += len(L)
        for x in L:
            desc, text, url = str(x.get("desc") or ""), str(x.get("attchmntText") or ""), str(x.get("attchmntFile") or ""); k = kind(desc, text); w = str(x.get("sort_date") or "")[:16]
            if not re.match(r"\d{4}-\d\d-\d\d \d\d:\d\d", w):
                try: w = dt.datetime.strptime(str(x.get("an_dt"))[:17], "%d-%b-%Y %H:%M").strftime("%Y-%m-%d %H:%M")
                except Exception: continue
            if not k or not re.match(r"https://[\w.-]*nseindia\.(?:com|in)/\S+$", url): continue
            seen[(k, desc[:45])] += 1; items.append((str(x.get("symbol") or "").strip(), w, k, text, url))
        b = a - dt.timedelta(days=1); time.sleep(0.8)
    if total:
        known = collections.defaultdict(dict)
        for p in glob.glob("data/results/20*.json"):
            z = json.load(open(p))
            for s, r in z["s"].items():
                if r.get("a"): known[s][z["q"]] = r["a"]
        for e, R in sort_docs(items, known).items():
            p = f"{OUT}/{e[:7]}.json"
            try: old = json.load(open(p))["s"]
            except Exception: old = {}
            if not last and not fails: old = {s: o for s, o in old.items() if s not in R}                    # everything is read afresh
            for s, o in R.items():
                c = old.setdefault(s, {"d": []}); urls = {z[2] for z in c["d"]}
                if o.get("r"): c["r"] = min(o["r"], c.get("r", "9"))
                for z in o["d"]:
                    if z[2] not in urls and len([1 for y in c["d"] if y[0] == z[0]]) < 2: c["d"].append(z)
            json.dump({"q": e, "s": dict(sorted(old.items()))}, open(p, "w"), separators=(",", ":"))
            n = collections.Counter(z[0] for o in old.values() for z in o["d"]); LOG.append(f"{e}: {len(old)} companies, {dict(n)}, {sum('r' in o for o in old.values())} with an announcement time")
        if not fails: json.dump({"to": now.date().isoformat(), "rules": RULES}, open(f"{OUT}/state.json", "w"))
    LOG.append(f"{total} announcements since {start}, {len(items)} kept, {fails} requests failed"); LOG.extend(f"   {k} {d}: {n}" for (k, d), n in seen.most_common(40))
    open("data/results/docs_log.txt", "w").write(f"Run (UTC): {dt.datetime.now(dt.timezone.utc):%Y-%m-%d %H:%M}\n" + "\n".join(LOG) + "\n"); print("\n".join(LOG))
    if not total: raise SystemExit(1)


if __name__ == "__main__": main()
