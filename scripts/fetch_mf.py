"""Mutual fund NAVs for every open-ended growth scheme in India.
Sources: AMFI NAVAll.txt (every scheme's latest NAV, category and fund house) and mfapi.in (full NAV history per scheme, free, built on AMFI data).
Writes: data/mf/index.json            one compact row per scheme (name, fund house, category, plan, NAV, returns, risk) for search, lists and ranking
        data/mf/c_<n>.json            NAV history (daily for the last 400 days, weekly before that, up to 5 years) for every scheme of one category
MODE=full   (default) download every scheme's history from mfapi.in (slow, run weekly)
MODE=daily  only read AMFI's latest NAV and add it to the saved history (fast, run every evening)
Env: LIMIT=N for a test run. Returns over 1 year are annualised (CAGR)."""
import json, math, os, re, time, datetime as dt
from concurrent.futures import ThreadPoolExecutor
import requests

MODE = os.environ.get("MODE", "full")
LIMIT = int(os.environ.get("LIMIT", "0") or 0)
OUT = "data/mf"; os.makedirs(OUT, exist_ok=True)
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"}
NOW = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M")
LOG = []
BAD = re.compile(r"IDCW|DIVIDEND|PAYOUT|REINVEST|BONUS|SEGREGATED|UNCLAIMED|FIXED MATURITY|FMP|INTERVAL|CAPITAL PROTECTION", re.I)


def parse_amfi():
    r = requests.get("https://www.amfiindia.com/spages/NAVAll.txt", headers=UA, timeout=90)
    r.raise_for_status()
    lines = r.text.replace("\r", "").split("\n")
    LOG.append(f"AMFI file: {len(r.text)} bytes, {len(lines)} lines; first lines: {[x[:70] for x in lines[:3]]}")
    cat = amc = ""
    rows = []
    bad = {"short": 0, "nav": 0, "date": 0}
    for line in lines:
        line = line.strip()
        if not line or line.startswith("Scheme Code"):
            continue
        if ";" not in line:
            if re.search(r"Schemes?\s*\(", line):
                cat = line
            else:
                amc = line
            continue
        p = [x.strip() for x in line.split(";")]
        if len(p) < 5 or not p[0].isdigit():
            bad["short"] += 1; continue
        try: nav = float(p[-2])
        except Exception: bad["nav"] += 1; continue
        d = None
        for f in ("%d-%b-%Y", "%d-%m-%Y", "%Y-%m-%d", "%d-%b-%y"):
            try: d = dt.datetime.strptime(p[-1], f).strftime("%Y-%m-%d"); break
            except Exception: pass
        if not d: bad["date"] += 1; continue
        mid = p[1:-2]
        isins = [x for x in mid if re.match(r"IN[A-Z0-9]{10}$", x)]
        names = [x for x in mid if x and x not in isins and x != "-"]
        rows.append({"c": p[0], "n": max(names, key=len) if names else "", "isin": isins[0] if isins else "", "a": amc, "cat": cat, "nav": nav, "d": d})
    LOG.append(f"AMFI parsed: {len(rows)} schemes; rejected {bad}; newest date {max((x['d'] for x in rows), default='none')}; sample category: {rows[0]['cat'] if rows else ''!r}")
    return rows


def select(rows):
    today = dt.date.today()
    out = []
    for x in rows:
        m = re.match(r"(Open Ended|Close Ended|Interval Fund)\s*Schemes?\s*\((.*)\)", x["cat"], re.I)
        if not m or m.group(1).lower() != "open ended": continue
        if BAD.search(x["n"]): continue
        if (today - dt.date.fromisoformat(x["d"])).days > 14: continue
        x["k"] = m.group(2).strip()
        x["p"] = "D" if re.search(r"DIRECT", x["n"], re.I) else "R"
        out.append(x)
    return out


LASTERR = [""]


def hist(code):
    for i in range(3):
        try:
            r = requests.get(f"https://api.mfapi.in/mf/{code}", headers=UA, timeout=40)
            LASTERR[0] = f"HTTP {r.status_code}: {r.text[:120]!r}"
            if r.status_code == 200:
                j = r.json()
                data = j.get("data") or []
                pts = []
                for q in data:
                    try: pts.append((dt.datetime.strptime(q["date"], "%d-%m-%Y").date(), float(q["nav"])))
                    except Exception: pass
                pts.sort()
                return pts
        except Exception as e: LASTERR[0] = repr(e)[:160]
        time.sleep(1.5 * (i + 1))
    return None


def thin(pts):
    """daily for the last 400 days, weekly (one point per ISO week, the last of the week) before that, at most 5 years"""
    if not pts: return pts
    last = pts[-1][0]
    keep, wk = [], {}
    for d, v in pts:
        if (last - d).days > 365 * 5 + 10: continue
        if (last - d).days <= 400: keep.append((d, v))
        else: wk[d.isocalendar()[:2]] = (d, v)
    return sorted(wk.values()) + keep


def at(pts, d):
    """last NAV on or before date d, only if it is no more than 10 days older"""
    best = None
    for x, v in pts:
        if x <= d: best = (x, v)
        else: break
    return best[1] if best and (d - best[0]).days <= 10 else None


def stats(pts):
    if len(pts) < 5: return {}
    last, nav = pts[-1]
    o = {}
    for k, days in (("r1", 30), ("r3", 91), ("r6", 182), ("y1", 365), ("y3", 365 * 3), ("y5", 365 * 5)):
        v0 = at(pts, last - dt.timedelta(days=days))
        if v0 and v0 > 0:
            tot = nav / v0
            o[k] = round((tot ** (365 / days) - 1) * 100, 2) if days > 365 else round((tot - 1) * 100, 2)
    w = [(d, v) for d, v in pts if (last - d).days <= 365 * 3]
    wk = {}
    for d, v in w: wk[d.isocalendar()[:2]] = v
    s = list(wk.values())
    if len(s) > 26:
        r = [math.log(s[i] / s[i - 1]) for i in range(1, len(s)) if s[i - 1] > 0]
        m = sum(r) / len(r); sd = (sum((x - m) ** 2 for x in r) / (len(r) - 1)) ** 0.5
        o["vol"] = round(sd * math.sqrt(52) * 100, 2)
        peak, dd = s[0], 0
        for v in s:
            peak = max(peak, v); dd = min(dd, v / peak - 1)
        o["dd"] = round(dd * 100, 1)
        yrs = (w[-1][0] - w[0][0]).days / 365
        if yrs > 1 and s[0] > 0:
            cagr = (s[-1] / s[0]) ** (1 / yrs) - 1
            o["sh"] = round((cagr - 0.065) / (sd * math.sqrt(52)), 2) if sd > 0 else None
    return o


def load_cat_files():
    store = {}
    idx = None
    try: idx = json.load(open(f"{OUT}/index.json"))
    except Exception: return store, None
    for c in idx.get("cats", []):
        try:
            for s in json.load(open(f"{OUT}/{c['f']}.json"))["s"]:
                store[s["c"]] = s
        except Exception: pass
    return store, idx


def main():
    rows = select(parse_amfi())
    if LIMIT: rows = rows[:LIMIT]
    LOG.append(f"AMFI: {len(rows)} open-ended growth schemes with a recent NAV")
    if not rows: raise SystemExit("no schemes selected, see log")
    store = {}
    if MODE == "daily":
        store, _ = load_cat_files()
        for x in rows:
            s = store.get(x["c"])
            if s:
                d = dt.date.fromisoformat(x["d"]); last = dt.date.fromisoformat(s["h"][-1][0])
                if d > last: s["h"].append([x["d"], x["nav"]])
        LOG.append(f"daily update: {len(store)} schemes had saved history")
    else:
        t = hist
        probe = t(rows[0]["c"]) if rows else None
        LOG.append(f"mfapi probe (scheme {rows[0]['c']}): {len(probe) if probe else 'FAILED, ' + LASTERR[0]} points")
        if not probe: raise SystemExit("mfapi.in is not reachable, see log")
        def job(x):
            p = hist(x["c"]); time.sleep(0.2)
            return x, p
        done = 0
        with ThreadPoolExecutor(max_workers=4) as ex:
            for x, p in ex.map(job, rows):
                done += 1
                if p and len(p) > 10:
                    store[x["c"]] = {"c": x["c"], "h": [[d.isoformat(), v] for d, v in thin(p)]}
                if done % 250 == 0: print(f"{done}/{len(rows)}", flush=True)
        LOG.append(f"full: history for {len(store)} of {len(rows)} schemes")
    # build the files
    cats, index = {}, []
    meta = {x["c"]: x for x in rows}
    for c, s in store.items():
        x = meta.get(c)
        if not x: continue
        h = [(dt.date.fromisoformat(d), v) for d, v in s["h"]]
        st = stats(h)
        row = {"c": c, "n": x["n"], "a": x["a"], "k": x["k"], "p": x["p"], "nav": h[-1][1], "d": h[-1][0].isoformat(), "i": x["isin"], **st}
        s["m"] = {"vol": st.get("vol"), "dd": st.get("dd"), "sh": st.get("sh")}
        index.append(row); cats.setdefault(x["k"], []).append(s)
    # category medians and rank for 1y and 3y (within the same plan)
    by = {}
    for r in index: by.setdefault((r["k"], r["p"]), []).append(r)
    for (k, p), L in by.items():
        for key in ("y1", "y3", "y5"):
            v = sorted(r[key] for r in L if r.get(key) is not None)
            if not v: continue
            med = v[len(v) // 2]
            for r in L:
                if r.get(key) is not None:
                    r[key + "r"] = 1 + sum(1 for q in v if q > r[key]); r[key + "n"] = len(v); r[key + "m"] = med
    clist = []
    for i, (k, L) in enumerate(sorted(cats.items())):
        f = f"c_{i}"
        json.dump({"k": k, "s": L}, open(f"{OUT}/{f}.json", "w"), separators=(",", ":"))
        clist.append({"k": k, "f": f, "n": len(L)})
    keep = {c["f"] for c in clist}
    for fn in os.listdir(OUT):
        if re.match(r"c_\d+\.json$", fn) and fn[:-5] not in keep: os.remove(f"{OUT}/{fn}")
    json.dump({"at": NOW, "n": len(index), "cats": clist, "rows": index}, open(f"{OUT}/index.json", "w"), separators=(",", ":"))
    LOG.append(f"index: {len(index)} schemes in {len(clist)} categories")


try:
    main()
finally:
    open(f"{OUT}/log.txt", "w").write(NOW + f" UTC mode={MODE}\n" + "\n".join(LOG) + "\n")
    print("\n".join(LOG))
