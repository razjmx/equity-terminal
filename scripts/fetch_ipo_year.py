"""Every IPO listed since 1 January: issue price, opening price on listing day, close that day, amount raised and price now -> data/mkt/ipo_year.json (Insights tab of the IPO page).
Runs last in the market part, after fetch_ipo_detail.py, and adds new listings by itself. January to December 2026 was filled in once from StockScans.
1. New listings: from data/mkt/ipo.json (NSE) and data/mkt/ipo_groww_list.json (Groww: also has the IPOs that list only on BSE).
2. Opening price, close and symbol: the official end-of-day files of NSE and BSE for the listing day; if a share is not found there, Groww's listing price.
3. Price now: the latest NSE / BSE file.
On 1 January a new year starts; the finished year is kept as data/mkt/ipo_year_<year>.json. Finished years go on getting the price now (and a listing of the last days of December that came late).
rows: n name, s symbol, isin, ex exchange, b main/sme, lt listing date, ip issue price, op opening price, os its source, cl close on listing day, sz raised in Rs crore, now price now, x times subscribed,
adj = shares now held for one share bought in the IPO (split or bonus since), so gain since issue = now * adj / ip."""
import csv, datetime as dt, difflib, glob, io, json, os, re, time, zipfile

F = "data/mkt/ipo_year.json"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "Accept": "*/*", "Accept-Language": "en-US,en;q=0.9"}
URL = {"NSE": ("https://nsearchives.nseindia.com/content/cm/BhavCopy_NSE_CM_0_0_0_{}_F_0000.csv.zip", "https://www.nseindia.com/"),
       "BSE": ("https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_{}_F_0000.CSV", "https://www.bseindia.com/")}
IST = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=5, minutes=30)
DAYS = {}


def num(x):
    try: v = float(str(x).replace(",", "").strip()); return v if v == v and v > 0 else None
    except Exception: return None


def nm(s):
    """name without Ltd, India, punctuation: used to match the same company between sources"""
    s = re.sub(r"\(.*?\)", " ", (s or "").lower()).replace("&", " and ").replace(".", "")
    return re.sub(r"[^a-z0-9]", "", re.sub(r"\b(limited|ltd|india|the|and|private|pvt|co|company)\b", " ", s))


def same(a, b):
    a, b = nm(a), nm(b)
    if not a or not b: return 0
    if a == b: return 1
    k = min(len(a), len(b))
    if k >= 5 and (a.startswith(b) or b.startswith(a)): return .95
    return difflib.SequenceMatcher(None, a, b).ratio()


def near(name, day, rows):
    """the row of this company, or None. With a listing day only rows of that day (+- 3 days) count"""
    best, bs = None, .84
    for r in rows:
        if day and abs((dt.date.fromisoformat(day) - dt.date.fromisoformat(r["lt"])).days) > 3: continue
        q = same(name, r["n"])
        if q > bs: best, bs = r, q
    return best


def session():
    try:
        from curl_cffi import requests as q; return q.Session(impersonate="chrome124")
    except Exception:
        import requests as q; return q.Session()


def bhav(S, ex, day):
    """end-of-day file of one exchange -> list of shares; [] when there is none for that day"""
    if (ex, day) in DAYS: return DAYS[ex, day]
    u, ref = URL[ex]; out = []
    for i in range(3):
        try:
            r = S.get(u.format(day.replace("-", "")), headers={**UA, "Referer": ref}, timeout=45)
            if r.status_code == 200:
                b = r.content
                if b[:2] == b"PK": z = zipfile.ZipFile(io.BytesIO(b)); b = z.read(z.namelist()[0])
                t = b.decode("utf-8", "replace")
                if "ISIN" not in t[:600]: break
                for x in csv.DictReader(io.StringIO(t)):
                    x = {(k or "").strip(): (v or "").strip() for k, v in x.items() if isinstance(v, str)}
                    if x.get("FinInstrmTp") != "STK": continue
                    o, c = num(x.get("OpnPric")), num(x.get("ClsPric"))
                    if o and c: out.append({"ex": ex, "s": x["TckrSymb"], "isin": x["ISIN"], "n": x.get("FinInstrmNm") or "", "o": o, "c": c, "p": num(x.get("PrvsClsgPric"))})
                break
            if r.status_code == 404: break
        except Exception as e: print(ex, day, type(e).__name__)
        time.sleep(3 + 4 * i)
    DAYS[ex, day] = out; time.sleep(.6)
    return out


def before(S, ex, day):
    """symbols that already traded on the last trading day before this one"""
    d0 = dt.date.fromisoformat(day)
    for i in range(1, 8):
        d = d0 - dt.timedelta(days=i)
        if d.weekday() > 4: continue
        L = bhav(S, ex, d.isoformat())
        if L: return {x["s"] for x in L}
    return None


def find(S, r):
    """the share of this IPO in the files of its listing day. First by name on both exchanges, confirmed by the issue price (= 'previous close' of the first day) or by the close.
    Then shares with another trading name (Oravel Stays = PRISMOYO), but only if they did not trade the day before: otherwise an old share at the same price could be taken"""
    F2 = {ex: bhav(S, ex, r["lt"]) for ex in ("NSE", "BSE")}; best = []
    for i, (ex, L) in enumerate(F2.items()):
        for x in L:
            q = 1 if r.get("s") and x["s"] == r["s"] else max(same(x["n"], r["n"]), .9 if len(x["s"]) >= 4 and nm(r["n"]).startswith(x["s"].lower()) else 0)
            ip = bool(x["p"] and r["ip"] and abs(x["p"] / r["ip"] - 1) < .002); cl = bool(r.get("cl") and abs(x["c"] / r["cl"] - 1) < .012)
            best.append((q, ip, cl, -i, x))
    a = [b for b in best if b[0] >= .8 and (b[1] or b[2] or (r.get("s") and b[4]["s"] == r["s"]))]
    if not a: a = [b for b in best if b[0] >= .9 or (b[1] and b[2])]; a = [b for b in a if b[4]["s"] not in (before(S, b[4]["ex"], r["lt"]) or {b[4]["s"]})]
    if not a: return None
    b = max(a, key=lambda b: (b[0] + .35 * b[1] + .5 * b[2], b[3]))
    if b[0] < .8: print(f"other trading name: {r['n']} = {b[4]['s']} ({b[4]['n']}, {b[4]['ex']})")
    return b[4]


def add_new(d):
    def rd(p):
        try: return json.load(open(p))
        except Exception: return {}
    y, n = str(d["year"]), 0
    today = f"{IST:%Y-%m-%d}"
    for g in rd("data/mkt/ipo_groww_list.json").get("rows") or []:
        lt = g.get("lt") or ""
        if not g.get("l") or lt[:4] != y or lt > today or re.search(r"\b(invit|reit)\b", g.get("n") or "", re.I): continue
        r = near(g["n"], lt, d["rows"]) or next((r for r in d["rows"] if r.get("s") and r["s"] == g["s"]), None)
        if not r:
            r = {"n": re.sub(r"\s+(Ltd|Limited)\.?$", "", g["n"]), "s": g["s"], "b": "sme" if g.get("sme") else "main", "lt": lt, "ip": g.get("ip"), "op": None, "cl": None, "sz": None, "now": None, "x": g.get("x")}
            d["rows"].append(r); n += 1
        r["s"] = r.get("s") or g["s"]; r["gw"] = g.get("lp") or r.get("gw")
        if r.get("x") is None: r["x"] = g.get("x")
    for p in rd("data/mkt/ipo.json").get("past") or []:
        if p.get("securityType") not in ("Equity", "SME"): continue
        try: lt = dt.datetime.strptime(p["listingDate"].title(), "%d-%b-%Y").strftime("%Y-%m-%d")
        except Exception: continue
        ip = num(re.sub(r"[^\d.]", "", re.sub(r"(?i)rs\.?", "", str(p.get("issuePrice") or ""))))
        try: shut = dt.datetime.strptime(p["ipoEndDate"].title(), "%d-%b-%Y").strftime("%Y-%m-%d")
        except Exception: continue
        if lt[:4] != y or lt > today or not ip or (dt.date.fromisoformat(lt) - dt.date.fromisoformat(shut)).days > 30: continue      # NSE also lists old IPOs here: moved from SME to the main board, partly paid shares, bonds
        r = near(p.get("company"), lt, d["rows"]) or next((r for r in d["rows"] if r.get("s") == p["symbol"]), None)
        if not r:
            r = {"n": re.sub(r"\s+(Ltd|Limited)\.?$", "", p["company"], flags=re.I), "s": p["symbol"], "b": "sme" if p["securityType"] == "SME" else "main", "lt": lt, "ip": ip, "op": None, "cl": None, "sz": None, "now": None, "x": p.get("x")}
            d["rows"].append(r); n += 1
        r["s"] = r.get("s") or p["symbol"]
        if not r.get("sz") and num(p.get("tot")): r["sz"] = round(p["tot"] * r["ip"] / 1e7, 1)
        if r.get("x") is None and p.get("x") is not None: r["x"] = round(p["x"], 2)
    return n


def main():
    y = IST.year
    d = json.load(open(F)) if os.path.exists(F) else {"year": y, "rows": []}
    if d["year"] < y:                                     # new year: complete and keep the old one, then start again
        json.dump(d, open(f"data/mkt/ipo_year_{d['year']}.json", "w"), ensure_ascii=False, separators=(",", ":")); d = {"year": y, "rows": []}
    S = session(); upd(S, d, F)
    for p in sorted(glob.glob("data/mkt/ipo_year_2*.json"), reverse=True):
        try: upd(S, json.load(open(p)), p, True)
        except Exception as e: print(p, "left as it is:", type(e).__name__, e)      # an old year must never stop this year's list


def upd(S, d, path, old=False):
    """new listings, opening prices and price now of one year. old: a finished year, where only listings of the last 20 days are looked up again"""
    since = f"{IST - dt.timedelta(days=20):%Y-%m-%d}"
    n = add_new(d); miss = []
    for r in sorted(d["rows"], key=lambda r: r["lt"]):
        if r.get("os") in ("NSE", "BSE") or (old and r["lt"] < since and r.get("op")): continue
        x = find(S, r)
        if x:
            if r.get("cl") and abs(x["c"] / r["cl"] - 1) > .03: print(f"close differs: {r['n']} {r['lt']} we have {r['cl']}, {x['ex']} {x['c']} (previous close {x['p']}, issue price {r['ip']})")
            r.update(op=x["o"], cl=x["c"], os=x["ex"], ex=x["ex"], isin=x["isin"], s=x["s"])
        elif r.get("gw"): r.update(op=r["gw"], os="Groww")
        if not r.get("op"): miss.append(f"{r['n']} {r['lt']}")
    for r in d["rows"]: r.pop("gw", None)
    # price now: latest day that has a file
    for i in range(8):
        day = f"{IST - dt.timedelta(days=i):%Y-%m-%d}"
        A, B = bhav(S, "NSE", day), bhav(S, "BSE", day)
        if A or B: break
    if A or B:
        gap = (dt.date.fromisoformat(day) - dt.date.fromisoformat(d.get("px") or day)).days
        by = {x["isin"]: x for x in B}; by.update({x["isin"]: x for x in A}); sy = {(x["ex"], x["s"]): x for x in A + B}; k = 0
        for r in d["rows"]:
            x = by.get(r.get("isin")) or sy.get((r.get("ex"), r.get("s")))       # a split changes the ISIN, not the symbol
            if not x: continue
            f = (r["now"] / x["c"]) if r.get("now") else 1
            if f > 1.45 and gap <= 5:          # daily price limits rule out a fall by a third within a few days: split or bonus
                m = round(f * 2) / 2; r["adj"] = r.get("adj", 1) * m; print(f"split or bonus: {r['n']} {r['now']} -> {x['c']}, now {r['adj']} shares for 1")
            r["now"] = x["c"]; k += 1
        if A: d["px"] = day
        print(f"price now: {k} of {len(d['rows'])} from {day}")
    d["rows"].sort(key=lambda r: (r["lt"], r["n"]), reverse=True); d["at"] = f"{dt.datetime.now(dt.timezone.utc):%Y-%m-%dT%H:%M:%SZ}"
    json.dump(d, open(path, "w"), ensure_ascii=False, separators=(",", ":"))
    print(f"IPOs {d['year']}: {len(d['rows'])}, new {n}, no opening price {len(miss)}: {', '.join(miss[:40])}")


if __name__ == "__main__": main()
