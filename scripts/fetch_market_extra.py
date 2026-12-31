"""Market data beyond stock prices, from NSE's public feeds. Writes small files into data/mkt/:
  fiidii.json  daily FII/FPI and DII cash-market buy / sell / net (history builds up day by day)
  ipo.json     open IPOs, upcoming IPOs, recent listings
  deals.json   bulk and block deals (about a year of trading days kept)
  insider.json insider trading (SEBI PIT) disclosures, last 30 days
  fno.json     F&O: lot sizes, futures OI and build-up by underlying, put/call ratio, option chain for the main indices
Each part runs on its own, so one feed failing does not stop the others. Prices and deals are public NSE data."""
import csv, io, json, os, time, zipfile, datetime as dt
try:   # Chrome-like TLS fingerprint: NSE's bot filter often refuses plain python-requests from cloud IPs
    from curl_cffi import requests as _cr
    requests = _cr
    _IMP = {"impersonate": "chrome124"}
except Exception:
    import requests
    _IMP = {}

OUT = "data/mkt"; os.makedirs(OUT, exist_ok=True)
H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
     "Accept": "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9", "Referer": "https://www.nseindia.com/"}
S = requests.Session(**_IMP); S.headers.update(H)
NOW = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M")
LOG = []


def warm():
    for u in ("https://www.nseindia.com/", "https://www.nseindia.com/market-data/live-equity-market"):
        try: S.get(u, timeout=25)
        except Exception: pass
        time.sleep(1.2)


def api(url, tries=3):
    for i in range(tries):
        try:
            r = S.get(url, timeout=40)
            if r.status_code == 200: return r.json()
        except Exception: pass
        time.sleep(2 + i * 2)
        if i == 1: warm()
    return None


def text(url, tries=3):
    for i in range(tries):
        try:
            r = S.get(url, timeout=60)
            if r.status_code == 200: return r
        except Exception: pass
        time.sleep(2 + i * 2)
    return None


def load(name, default):
    try: return json.load(open(f"{OUT}/{name}"))
    except Exception: return default


def save(name, obj):
    json.dump(obj, open(f"{OUT}/{name}", "w"), separators=(",", ":"), ensure_ascii=False)


def num(v):
    try:
        if v is None or str(v).strip() in ("", "-"): return None
        return float(str(v).replace(",", ""))
    except Exception: return None


def iso(s):
    """'01-Dec-2026' or '2026-12-01' -> '2026-12-01'"""
    s = str(s or "").strip()
    for f in ("%d-%b-%Y", "%Y-%m-%d", "%d-%m-%Y", "%d %b %Y", "%d-%b-%y"):
        try: return dt.datetime.strptime(s[:11] if f.startswith("%d-%b-%Y") else s, f).strftime("%Y-%m-%d")
        except Exception: pass
    return s


def part(name):
    def deco(fn):
        def run():
            try:
                fn(); LOG.append(f"{name}: ok")
            except Exception as e:
                LOG.append(f"{name}: FAILED {e!r}"[:200])
            print(LOG[-1], flush=True)
        return run
    return deco


@part("FII/DII")
def fiidii():
    j = api("https://www.nseindia.com/api/fiidiiTradeReact")
    if not j: raise RuntimeError("no data")
    hist = load("fiidii.json", {"rows": []})["rows"]
    day = {}
    for x in j:
        d = iso(x.get("date")); c = str(x.get("category", "")).upper()
        k = "fii" if "FII" in c or "FPI" in c else "dii" if "DII" in c else None
        if not k: continue
        o = day.setdefault(d, {"d": d})
        o[k + "_buy"], o[k + "_sell"], o[k + "_net"] = num(x.get("buyValue")), num(x.get("sellValue")), num(x.get("netValue"))
    by = {r["d"]: r for r in hist}
    by.update(day)
    rows = sorted(by.values(), key=lambda r: r["d"])[-500:]
    save("fiidii.json", {"at": NOW, "unit": "₹ crore", "rows": rows})


@part("IPO")
def ipo():
    cur = api("https://www.nseindia.com/api/ipo-current-issue") or []
    up = api("https://www.nseindia.com/api/all-upcoming-issues?category=ipo") or []
    past = api("https://www.nseindia.com/api/public-past-issues") or []
    if not (cur or up or past): raise RuntimeError("no data")
    past = [p for p in past if isinstance(p, dict)]
    past.sort(key=lambda p: iso(p.get("listingDate")), reverse=True)
    keep = ("symbol", "companyName", "company", "ipoStartDate", "ipoEndDate", "listingDate", "priceRange", "issuePrice", "securityType")
    past = [{k: p.get(k) for k in keep} for p in past[:150]]
    save("ipo.json", {"at": NOW, "current": cur, "upcoming": up, "past": past})


@part("Deals")
def deals():
    old = load("deals.json", {"rows": []})["rows"]
    new = []
    for kind, url in (("Bulk", "https://nsearchives.nseindia.com/content/equities/bulk.csv"),
                      ("Block", "https://nsearchives.nseindia.com/content/equities/block.csv")):
        r = text(url)
        if not r: continue
        for row in csv.DictReader(io.StringIO(r.text)):
            row = {(k or "").strip(): (v or "").strip() for k, v in row.items()}
            if not row.get("Symbol"): continue
            new.append({"d": iso(row.get("Date")), "k": kind, "s": row["Symbol"], "n": row.get("Security Name"), "c": row.get("Client Name"),
                        "t": (row.get("Buy/Sell") or "")[:1].upper(), "q": num(row.get("Quantity Traded")),
                        "p": num(row.get("Trade Price / Wght. Avg. Price"))})
    if not new: raise RuntimeError("no data")
    dates = {r["d"] for r in new}
    rows = [r for r in old if r["d"] not in dates] + new
    keep = sorted({r["d"] for r in rows})[-260:]
    rows = [r for r in rows if r["d"] in keep]
    save("deals.json", {"at": NOW, "rows": rows})


@part("Insider")
def insider():
    to = dt.date.today(); fr = to - dt.timedelta(days=30)
    S.headers["Referer"] = "https://www.nseindia.com/companies-listing/corporate-filings-insider-trading"
    try: S.get(S.headers["Referer"], timeout=25)
    except Exception: pass
    rows = None
    for days in (30, 14, 7):
        fr = to - dt.timedelta(days=days)
        j = api(f"https://www.nseindia.com/api/corporates-pit?index=equities&from_date={fr:%d-%m-%Y}&to_date={to:%d-%m-%Y}")
        rows = (j or {}).get("data") if isinstance(j, dict) else j
        print(f"insider {days} days: {len(rows or [])} rows", flush=True)
        if rows: break
    if not rows:                                       # say what NSE answered, so that the address can be corrected
        try: r = S.get("https://www.nseindia.com/api/corporates-pit?index=equities", timeout=40); why = f"HTTP {r.status_code} {r.text[:160]!r}"; rows = (r.json() or {}).get("data") if r.status_code == 200 else None
        except Exception as e: why = repr(e)[:160]
    S.headers["Referer"] = "https://www.nseindia.com/"
    if not rows: raise RuntimeError("no rows: " + why)
    rows = rows[:3000]
    print("insider fields:", sorted(rows[0].keys()), flush=True)
    save("insider.json", {"at": NOW, "rows": rows})


def bhav():
    d = dt.date.today()
    for _ in range(12):
        if d.weekday() < 5:
            r = text(f"https://nsearchives.nseindia.com/content/fo/BhavCopy_NSE_FO_0_0_0_{d:%Y%m%d}_F_0000.csv.zip", tries=2)
            if r:
                z = zipfile.ZipFile(io.BytesIO(r.content))
                return d, list(csv.DictReader(io.StringIO(z.read(z.namelist()[0]).decode("utf-8", "ignore"))))
        d -= dt.timedelta(days=1)
    raise RuntimeError("no F&O bhavcopy found")


@part("F&O")
def fno():
    d, rows = bhav()
    lots = {}
    r = text("https://nsearchives.nseindia.com/content/fo/fo_mktlots.csv")
    if r:
        for row in csv.reader(io.StringIO(r.text)):
            if len(row) > 2 and row[1].strip() not in ("SYMBOL", ""):
                v = num(row[2])
                if v: lots[row[1].strip()] = int(v)
    fut, opt = {}, {}
    for x in rows:
        tp, sym = x.get("FinInstrmTp"), (x.get("TckrSymb") or "").strip()
        if tp in ("IDF", "STF"): fut.setdefault(sym, []).append(x)
        elif tp in ("IDO", "STO"): opt.setdefault(sym, []).append(x)
    und = []
    for sym, L in fut.items():
        L.sort(key=lambda x: x.get("XpryDt") or "")
        n = L[0]  # near month
        cl, pv, oi, ch = num(n.get("ClsPric")), num(n.get("PrvsClsgPric")), num(n.get("OpnIntrst")), num(n.get("ChngInOpnIntrst"))
        tot_oi = sum(num(y.get("OpnIntrst")) or 0 for y in L); tot_ch = sum(num(y.get("ChngInOpnIntrst")) or 0 for y in L)
        pchg = (cl / pv - 1) * 100 if cl and pv else None
        ochg = tot_ch / (tot_oi - tot_ch) * 100 if tot_oi and tot_oi != tot_ch else None
        sig = None
        if pchg is not None and ochg is not None:
            sig = ("Long build-up" if pchg >= 0 and ochg >= 0 else "Short build-up" if pchg < 0 and ochg >= 0
                   else "Short covering" if pchg >= 0 else "Long unwinding")
        O = opt.get(sym, [])
        ce = sum(num(y.get("OpnIntrst")) or 0 for y in O if y.get("OptnTp") == "CE")
        pe = sum(num(y.get("OpnIntrst")) or 0 for y in O if y.get("OptnTp") == "PE")
        und.append({"s": sym, "i": 1 if n.get("FinInstrmTp") == "IDF" else 0, "px": cl, "chg": round(pchg, 2) if pchg is not None else None,
                    "oi": tot_oi, "oic": round(ochg, 2) if ochg is not None else None, "vol": sum(num(y.get("TtlTradgVol")) or 0 for y in L),
                    "val": round(sum(num(y.get("TtlTrfVal")) or 0 for y in L) / 1e7, 1), "pcr": round(pe / ce, 2) if ce else None,
                    "lot": lots.get(sym), "sig": sig, "exp": n.get("XpryDt")})
    chains = {}
    for sym in ("NIFTY", "BANKNIFTY", "FINNIFTY", "MIDCPNIFTY"):
        O = opt.get(sym) or []
        if not O: continue
        e = min({x.get("XpryDt") for x in O if x.get("XpryDt")})
        O = [x for x in O if x.get("XpryDt") == e]
        spot = num(O[0].get("UndrlygPric"))
        by = {}
        for x in O:
            k = num(x.get("StrkPric")); o = by.setdefault(k, {"k": k, "ce": 0, "cec": 0, "pe": 0, "pec": 0, "cl": None, "pl": None})
            side = "ce" if x.get("OptnTp") == "CE" else "pe"
            o[side] = num(x.get("OpnIntrst")) or 0; o[side + "c"] = num(x.get("ChngInOpnIntrst")) or 0
            o["cl" if side == "ce" else "pl"] = num(x.get("ClsPric"))
        ks = sorted(k for k in by if k is not None)
        pain = {}
        for k in ks:
            pain[k] = sum(by[j]["ce"] * max(0, k - j) + by[j]["pe"] * max(0, j - k) for j in ks)
        mp = min(pain, key=pain.get) if pain else None
        rows_ = [by[k] for k in ks if spot and abs(k / spot - 1) <= 0.08]
        cet, pet = sum(by[k]["ce"] for k in ks), sum(by[k]["pe"] for k in ks)
        chains[sym] = {"exp": e, "spot": spot, "pcr": round(pet / cet, 2) if cet else None, "maxpain": mp, "rows": rows_}
    if not und: raise RuntimeError("no futures rows parsed (column names may have changed)")
    save("fno.json", {"at": NOW, "date": d.strftime("%Y-%m-%d"), "und": und, "chain": chains})


if __name__ == "__main__":
    warm()
    for f in (fiidii, ipo, deals, insider, fno):
        f(); time.sleep(1.5)
    open(f"{OUT}/log.txt", "w").write(NOW + " UTC\n" + "\n".join(LOG) + "\n")
