"""NSE-listed ETFs -> data/mf/etf.json. List from NSE (eq_etfseclist.csv), prices from Yahoo Finance.
One row per ETF: price, returns, volatility, average daily traded value, 120-day sparkline."""
import bisect, calendar
import csv, io, json, math, os, re, sys, datetime as dt
import pandas as pd
import requests
import yfinance as yf

os.makedirs("data/mf/etf", exist_ok=True)
NOW = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M")
H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"}
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from etf_classify import classify
log = []
etfs = {}
for u in ("https://nsearchives.nseindia.com/content/equities/eq_etfseclist.csv", "https://archives.nseindia.com/content/equities/eq_etfseclist.csv"):
    try:
        r = requests.get(u, headers=H, timeout=40)
        if r.status_code == 200 and "Symbol" in r.text[:500]:
            rd = csv.DictReader(io.StringIO(r.text))
            for x in rd:
                x = {(k or "").strip(): (v or "").strip() for k, v in x.items()}
                s = x.get("Symbol")
                if s:
                    isin = next((v for v in x.values() if re.match(r"IN[A-Z0-9]{10}$", v or "")), "")
                    und = next((v for k, v in x.items() if "UNDERLY" in k.upper() and v), "")
                    etfs[s] = {"n": x.get("SecurityName") or x.get("Security Name") or s, "u": und, "isin": isin}
            log.append("NSE columns: " + ", ".join(rd.fieldnames or []))
            log.append(f"NSE ETF list: {len(etfs)} ETFs from {u.split('/')[2]}")
            break
        log.append(f"{u.split('/')[2]}: HTTP {r.status_code}")
    except Exception as e:
        log.append(f"{u.split('/')[2]}: {e!r}"[:160])
if not etfs:
    for s, n, u in (("NIFTYBEES", "Nippon India ETF Nifty 50 BeES", "Nifty 50"), ("BANKBEES", "Nippon India ETF Nifty Bank BeES", "Nifty Bank"),
                    ("GOLDBEES", "Nippon India ETF Gold BeES", "Gold"), ("SILVERBEES", "Nippon India Silver ETF", "Silver"), ("JUNIORBEES", "Nippon India ETF Nifty Next 50 Junior BeES", "Nifty Next 50"),
                    ("LIQUIDBEES", "Nippon India ETF Liquid BeES", "Liquid"), ("MON100", "Motilal Oswal Nasdaq 100 ETF", "Nasdaq 100"), ("ITBEES", "Nippon India ETF Nifty IT", "Nifty IT"),
                    ("SETFNIF50", "SBI Nifty 50 ETF", "Nifty 50"), ("CPSEETF", "CPSE ETF", "Nifty CPSE")):
        etfs[s] = {"n": n, "u": u}
    log.append("NSE ETF list unavailable, used a short built-in list")
# official scheme names from AMFI, matched by ISIN (NSE's own names are short codes)
amfi = {}
code_by_isin = {}
try:
    ra = requests.get("https://www.amfiindia.com/spages/NAVAll.txt", headers=H, timeout=90)
    for line in ra.content.decode("utf-8", "replace").replace("\r", "").split("\n"):
        p = [q.strip() for q in line.split(";")]
        if len(p) >= 6 and p[0].isdigit():
            nm = max([q for q in p[1:-2] if q and not re.match(r"IN[A-Z0-9]{10}$", q) and q != "-"] or [""], key=len)
            for q in p[1:-2]:
                if re.match(r"IN[A-Z0-9]{10}$", q): amfi[q] = nm; code_by_isin[q] = p[0]
    log.append(f"AMFI names by ISIN: {len(amfi)}")
except Exception as e:
    log.append(f"AMFI names failed: {e!r}"[:120])
for s_, o in etfs.items():
    fn = amfi.get(o.get("isin", ""), "")
    o["fn"] = fn
    o["code"] = code_by_isin.get(o.get("isin", ""), "")
    o["g"], o["ix"] = classify(s_, fn) if fn else classify(s_, o["n"])
    o["matched"] = bool(fn)
log.append(f"matched to an official name: {sum(1 for o in etfs.values() if o['matched'])} of {len(etfs)}")
syms = sorted(etfs)
rows = []
# Yahoo sometimes returns no price for the latest few days of most ETFs (18, 21 and 22 Dec 2026), which would make a 1-day change span a week.
# NSE's own daily files for the last 12 weekdays fill the days that are missing.
NSE = {}
try:
    from fetch_nse_bhav import download as nse_file, parse_bhav
    miss = []
    for k in range(1, 17):
        day = dt.date.today() - dt.timedelta(days=k)
        if day.weekday() > 4: continue
        t = nse_file(day, miss)
        d_, recs = parse_bhav(t) if t else (None, {})
        if d_: NSE[dt.date.fromisoformat(d_)] = {q: (x["c"], x["v"] or 0) for q, x in recs.items() if x["c"]}
    log.append(f"NSE daily files read: {len(NSE)}, newest {max(NSE) if NSE else 'none'}")
except Exception as e:
    log.append(f"NSE daily files failed: {e!r}"[:160])
filled = [0, 0]


def fill(s, idx, c, v):
    """add the days NSE has and Yahoo left out (not before Yahoo's first day); a price far from its neighbour is left out"""
    have = set(idx); new = []
    for d in sorted(NSE):
        q = NSE[d].get(s)
        if d in have or not q or not idx or d < idx[0]: continue
        j = bisect.bisect_right(idx, d) - 1
        if 0.75 < q[0] / c[j] < 1.33: new.append((d, q[0], q[1]))
    if not new: return idx, c, v
    filled[0] += 1; filled[1] += len(new)
    z = sorted(list(zip(idx, c, v)) + new)
    return [a for a, _, _ in z], [b for _, b, _ in z], [e for _, _, e in z]


for i in range(0, len(syms), 40):
    b = syms[i:i + 40]
    tk = [s + ".NS" for s in b]
    try:
        data = yf.download(tk, period="5y", auto_adjust=False, group_by="ticker", threads=True, progress=False)
    except Exception as e:
        log.append(f"batch error {e!r}"[:120]); continue
    for s in b:
        try:
            sub = data[s + ".NS"] if isinstance(data.columns, pd.MultiIndex) else data
            sub = sub.dropna(subset=["Close"])
            if len(sub) < 5: continue
            c = [float(x) for x in sub["Close"]]; v = [float(x) if pd.notna(x) else 0 for x in sub["Volume"]]
            idx, c, v = fill(s, [x.date() for x in sub.index], c, v)
            r = lambda k: round((c[-1] / c[-1 - k] - 1) * 100, 2) if len(c) > k and c[-1 - k] else None
            lr = [math.log(c[j] / c[j - 1]) for j in range(max(1, len(c) - 252), len(c)) if c[j - 1] > 0 and c[j] > 0]
            vol = None
            if len(lr) > 30:
                m = sum(lr) / len(lr); vol = round((sum((x - m) ** 2 for x in lr) / (len(lr) - 1)) ** 0.5 * math.sqrt(252) * 100, 2)
            tv = round(sum(c[j] * v[j] for j in range(len(c) - 63, len(c))) / 63 / 1e7, 2) if len(c) > 63 else None
            def ago(months):
                """return from the same calendar day so many months ago (the close on that day or the last one before it); over a year: annualised"""
                y, mo = divmod(idx[-1].year * 12 + idx[-1].month - 1 - months, 12)
                t = dt.date(y, mo + 1, min(idx[-1].day, calendar.monthrange(y, mo + 1)[1])); j = bisect.bisect_right(idx, t) - 1
                if j < 0 or (t - idx[j]).days > 10 or not c[j]: return None
                g = c[-1] / c[j]
                return round((g ** (365 / (idx[-1] - t).days) - 1) * 100, 2) if months > 12 else round((g - 1) * 100, 2)
            E0 = dt.date(2000, 1, 1)
            keep = {}
            for j, (dd, cc) in enumerate(zip(idx, c)):
                keep[j if j >= len(c) - 260 else dd.isocalendar()[:2]] = (dd, cc)
            pts = sorted(keep.values())
            json.dump({"s": s, "d": [(dd - E0).days for dd, _ in pts], "c": [round(cc, 3) for _, cc in pts]}, open(f"data/mf/etf/{s}.json", "w"), separators=(",", ":"))
            rows.append({"s": s, "n": etfs[s]["fn"] or etfs[s]["n"], "u": etfs[s]["u"], "g": etfs[s]["g"], "ix": etfs[s]["ix"], "c": etfs[s]["code"], "px": round(c[-1], 2), "d": idx[-1].isoformat(), "chg": r(1), "r1m": ago(1), "r6m": ago(6),
                         "r1y": ago(12), "r3y": ago(36), "vol": vol, "tv": tv, "y": [round(x, 2) for x in c[-120:]]})
        except Exception:
            continue
rows.sort(key=lambda x: -(x["tv"] or 0))
json.dump({"at": NOW, "rows": rows}, open("data/mf/etf.json", "w"), separators=(",", ":"))
log.append(f"days filled from NSE: {filled[1]} in {filled[0]} ETFs")
from collections import Counter
log.append(f"etf.json: {len(rows)} ETFs with prices; latest day {Counter(r['d'] for r in rows).most_common(3)}")
log.append("unclassified: " + "; ".join(f"{r['s']}={r['n']}" for r in rows if r["g"] == "Other")[:1500])
open("data/mf/etf_log.txt", "w").write(NOW + " UTC\n" + "\n".join(log) + "\n")
print("\n".join(log))
