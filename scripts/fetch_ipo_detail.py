"""Saves NSE's detailed IPO data (one small JSON per IPO) to data/mkt/ipo_detail/<SYMBOL>.json.
Runs after fetch_market_extra.py in the same workflow, because it reads data/mkt/ipo.json for the list of IPOs.
Also keeps one subscription snapshot per day (so the site can show day-wise subscription for open IPOs)."""
import json, os, re, time, datetime as dt
try:
    from curl_cffi import requests as _cr
    requests = _cr
    _IMP = {"impersonate": "chrome124"}
except Exception:
    import requests
    _IMP = {}

OUT = "data/mkt/ipo_detail"
H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
     "Accept": "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9", "Referer": "https://www.nseindia.com/"}
S = requests.Session(**_IMP); S.headers.update(H)
NOW = dt.datetime.now(dt.timezone.utc)
IST_DAY = (NOW + dt.timedelta(hours=5, minutes=30)).strftime("%Y-%m-%d")
PAST_MAX = 30


def warm():
    for u in ("https://www.nseindia.com/", "https://www.nseindia.com/market-data/all-upcoming-issues-ipo"):
        try: S.get(u, timeout=25)
        except Exception: pass
        time.sleep(1.2)


def api(url, tries=3):
    for i in range(tries):
        try:
            r = S.get(url, timeout=40)
            if r.status_code == 200: return r.json()
        except Exception:
            pass
        time.sleep(2 + 2 * i)
        if i == 1: warm()
    return None


def fnum(v):
    try: return float(str(v).replace(",", ""))
    except Exception: return None


def clean(v):
    v = str(v if v is not None else "").strip()
    if len(v) > 1 and v[0] == '"' and v[-1] == '"': v = v[1:-1].strip()
    return v


def trim(j, series, old=None):
    """Reduce NSE's ipo-detail response to what the site shows."""
    info = []
    for d in ((j.get("issueInfo") or {}).get("dataList") or []):
        t, v = d.get("title"), clean(d.get("value"))
        if not t or v == "": continue
        u = None
        m = re.search(r"href=([^\s>]+)", v)
        if m: u = m.group(1).strip("'\""); v = re.sub(r"<[^>]+>", "", v).strip()
        elif v.startswith("http"): u = v
        info.append({"t": t, "v": v if not v.startswith("http") else "", **({"u": u} if u else {})})
    cat = []
    ac = j.get("activeCat") or {}
    for r in (ac.get("dataList") or [])[1:]:
        cat.append({"sr": r.get("srNo") or "T", "n": r.get("category"), "off": fnum(r.get("noOfShareOffered")),
                    "bid": fnum(r.get("noOfSharesBid")), "x": fnum(r.get("noOfTotalMeant"))})
    bd = []
    for r in (j.get("bidDetails") or []):
        bd.append({"sr": r.get("srNo") or "T", "n": r.get("category"), "off": fnum(r.get("noOfSharesOffered")),
                   "bid": fnum(r.get("noOfsharesBid") or r.get("noOfshareBid")), "x": fnum(r.get("noOfTime")),
                   "apps": fnum(r.get("noofapplication"))})

    def dem(rows):
        out = []
        for r in rows or []:
            q = fnum(r.get("cumQty"))
            if q is not None: out.append([r.get("price"), q])
        return out
    o = {"symbol": (j.get("issueInfo") or {}).get("symbol") or j.get("companyName"), "series": series,
         "at": NOW.strftime("%Y-%m-%dT%H:%M:%SZ"), "name": ((j.get("issueInfo") or {}).get("heading") or "").strip() or None,
         "info": info, "cat": cat, "cat_t": ac.get("updateTime"), "bd": bd,
         "nse": dem(j.get("demandDataNSE")), "bse": dem(j.get("demandDataBSE")),
         "nse_t": (j.get("demandGraph") or {}).get("timestamp"), "bse_t": (j.get("demandGraphALL") or {}).get("timestamp"),
         "x_all": fnum((j.get("demandGraphALL") or {}).get("noOfTimesIssueSubscribed")),
         "total_bid": fnum((j.get("demandGraphALL") or {}).get("totalBidRecieved"))}
    if not o["name"]:
        for d in ((j.get("issueInfo") or {}).get("dataList") or []):
            if d.get("title") and d.get("value") == "" : o["name"] = d["title"]; break
    # day-wise subscription snapshots, one per IST day (the latest of the day wins)
    snaps = [s for s in ((old or {}).get("snaps") or []) if s.get("d") != IST_DAY]
    g = {c["sr"]: c.get("x") for c in cat}
    tot = g.get("T")
    if tot:
        snaps.append({"d": IST_DAY, "t": o["at"], "all": tot, "qib": g.get("1"), "bnii": g.get("2.1"), "snii": g.get("2.2"),
                      "nii": g.get("2"), "ret": g.get("3")})
    o["snaps"] = sorted(snaps, key=lambda s: s["d"])[-12:]
    return o


def series_of(r):
    return "SME" if re.search("sme", " ".join(str(r.get(k) or "") for k in ("segment", "series", "securityType")), re.I) else "EQ"


def groww_list():
    """Groww's IPO list page: listing prices for listed IPOs, and IPOs that have closed but are not listed yet (NSE drops those from its lists)."""
    try:
        r = S.get("https://groww.in/ipo", timeout=40)
        m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', r.text, re.S)
        pp = json.loads(m.group(1))["props"]["pageProps"]
    except Exception as e:
        print("Groww list failed:", type(e).__name__); return []
    rows = []
    for x in pp.get("closedDataList") or []:
        sy = x.get("symbol")
        if not sy: continue
        lt = x.get("listingTimestamp")
        try: lt = (dt.datetime.fromtimestamp(int(lt) / 1000, dt.timezone.utc) + dt.timedelta(hours=5, minutes=30)).strftime("%Y-%m-%d")
        except Exception: lt = None
        rows.append({"s": sy, "n": x.get("companyName"), "sme": str(x.get("isSme")).lower() == "true", "ip": fnum(x.get("issuePrice")),
                     "lp": fnum(x.get("listingPrice")), "l": str(x.get("isListed")).lower() == "true", "o": x.get("openingDate"),
                     "c": x.get("closingDate"), "a": (x.get("allotmentDate") or "")[:10] or None, "lt": lt, "x": fnum(x.get("overallSubscription"))})
    if rows:
        os.makedirs("data/mkt", exist_ok=True)
        json.dump({"at": NOW.strftime("%Y-%m-%dT%H:%M:%SZ"), "rows": rows}, open("data/mkt/ipo_groww_list.json", "w"), ensure_ascii=False, separators=(",", ":"))
    return rows


def main():
    os.makedirs(OUT, exist_ok=True)
    d = json.load(open("data/mkt/ipo.json"))
    todo, seen = [], set()
    for r in (d.get("current") or []) + (d.get("upcoming") or []):
        todo.append(r)
    n = 0
    for r in (d.get("past") or []):
        if r.get("securityType") in ("Equity", "SME") and not re.match(r"\d", r.get("symbol") or "") and n < PAST_MAX:
            todo.append(r); n += 1
    warm()
    today = IST_DAY
    for g in groww_list():
        if not g["l"] and g.get("c") and g["c"] <= today and (dt.date.fromisoformat(today) - dt.date.fromisoformat(g["c"])).days <= 14:
            todo.append({"symbol": g["s"], "securityType": "SME" if g["sme"] else "Equity"})
    ok = 0
    for r in todo:
        s = r.get("symbol")
        if not s or s in seen: continue
        seen.add(s)
        ser = series_of(r)
        j = api(f"https://www.nseindia.com/api/ipo-detail?symbol={s}&series={ser}")
        if not j or not (j.get("issueInfo") or j.get("activeCat")):
            print("no detail", s); continue
        p = f"{OUT}/{s}.json"
        old = None
        if os.path.exists(p):
            try: old = json.load(open(p))
            except Exception: pass
        o = trim(j, ser, old)
        o["symbol"] = s
        # same figures the detail page shows: combined NSE+BSE subscription, and issue size including the anchor portion
        tc = next((c for c in o["cat"] if c["sr"] == "T"), {})
        iz = next((x["v"] for x in o["info"] if x["t"].startswith("Issue Size")), "").replace(",", "")
        m = re.search(r"anchor[^0-9]*(\d+)", iz, re.I)
        anc = int(m.group(1)) if m and int(m.group(1)) >= 10000 else 0
        if tc.get("off"): r["tot"] = tc["off"] + anc
        xs = tc.get("x") or o.get("x_all")
        if xs: r["x"] = xs
        json.dump(o, open(p, "w"), ensure_ascii=False, separators=(",", ":"))
        ok += 1
        time.sleep(0.8)
    json.dump(d, open("data/mkt/ipo.json", "w"), ensure_ascii=False)
    print(f"IPO detail: {ok} of {len(seen)} saved")


if __name__ == "__main__":
    main()
