"""FII / DII / Client / Pro positions in futures and options, from NSE's daily participant-wise files.
Writes data/mkt/fii_deriv.json: rows [{d, oi:{FII:{...}}, v:{...}}]  (oi = open interest in contracts, v = contracts traded).
Keys: fil/fis = index futures long/short, fsl/fss = stock futures long/short,
      oicl/oics/oipl/oips = index options call-long/call-short/put-long/put-short, oscl/oscs/ospl/osps = same for stock options.
Usage: fetch_fii_deriv.py [days_back]   default 6 (fills recent gaps); use 420 once for about a year of history."""
import csv, datetime as dt, io, sys, time
import fetch_market_extra as M

BASE = "https://nsearchives.nseindia.com/content/nsccl/fao_participant_%s_%s.csv"
WARMED = [False]


def colkey(h):
    h = " ".join(str(h).lower().split())
    if h.startswith("total") or "client" in h:
        return None
    seg = "f" if "future" in h else "o" if "option" in h else None
    u = "i" if "index" in h else "s" if "stock" in h else None
    s = "l" if h.endswith("long") else "s" if h.endswith("short") else None
    if not (seg and u and s):
        return None
    if seg == "f":
        return "f" + u + s
    return "o" + u + ("c" if "call" in h else "p") + s


def parse(txt):
    rows = list(csv.reader(io.StringIO(txt)))
    hi = next((i for i, r in enumerate(rows) if r and "client type" in r[0].lower()), None)
    if hi is None:
        return {}
    keys = [colkey(c) for c in rows[hi]]
    out = {}
    for r in rows[hi + 1:]:
        if not r or not r[0].strip():
            continue
        name = r[0].strip()
        nm = {"client": "Client", "dii": "DII", "fii": "FII", "pro": "Pro"}.get(name.lower())
        if not nm:
            continue
        d = {}
        for k, v in zip(keys, r):
            n = M.num(v)
            if k and n is not None:
                d[k] = int(n)
        out[nm] = d
    return out


def get(url):
    for i in (0, 1):
        try:
            r = M.S.get(url, timeout=40)
            if r.status_code == 404:
                return None
            if r.status_code == 200 and len(r.content) > 100 and b"<html" not in r.content[:300].lower():
                return r.text
        except Exception:
            pass
        if i == 0 and not WARMED[0]:
            WARMED[0] = True
            M.warm()
        time.sleep(1)
    return None


def main():
    back = int(sys.argv[1]) if len(sys.argv) > 1 else 6
    data = M.load("fii_deriv.json", {"rows": []})
    by = {r["d"]: r for r in data["rows"]}
    today = dt.date.today(); got = miss = bad = 0
    for k in range(back + 1):
        d = today - dt.timedelta(days=k)
        if d.weekday() > 4:
            continue
        iso = d.isoformat()
        if k > 5 and by.get(iso, {}).get("oi") and by[iso].get("v"):
            continue
        ds = d.strftime("%d%m%Y")
        oi = get(BASE % ("oi", ds))
        if oi is None:
            miss += 1; time.sleep(0.3); continue
        po = parse(oi)
        if not po.get("FII"):
            bad += 1; print("could not read the OI file for", iso, flush=True); continue
        vol = get(BASE % ("vol", ds))
        by[iso] = {"d": iso, "oi": po, "v": parse(vol) if vol else {}}
        got += 1; time.sleep(0.4)
    rows = sorted(by.values(), key=lambda r: r["d"])[-420:]
    M.save("fii_deriv.json", {"at": M.NOW, "unit": "contracts", "rows": rows})
    print("fii_deriv: stored %d days (new %d, no file %d, unreadable %d); latest %s" % (len(rows), got, miss, bad, rows[-1]["d"] if rows else "-"), flush=True)


if __name__ == "__main__":
    M.warm()
    main()
