"""NSE-listed ETFs -> data/mf/etf.json. List from NSE (eq_etfseclist.csv), prices from Yahoo Finance.
One row per ETF: price, returns, volatility, average daily traded value, 120-day sparkline."""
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
            r = lambda k: round((c[-1] / c[-1 - k] - 1) * 100, 2) if len(c) > k and c[-1 - k] else None
            r3 = round(((c[-1] / c[-757]) ** (1 / 3) - 1) * 100, 2) if len(c) > 757 and c[-757] else None
            lr = [math.log(c[j] / c[j - 1]) for j in range(max(1, len(c) - 252), len(c)) if c[j - 1] > 0 and c[j] > 0]
            vol = None
            if len(lr) > 30:
                m = sum(lr) / len(lr); vol = round((sum((x - m) ** 2 for x in lr) / (len(lr) - 1)) ** 0.5 * math.sqrt(252) * 100, 2)
            tv = round(sum(c[j] * v[j] for j in range(len(c) - 63, len(c))) / 63 / 1e7, 2) if len(c) > 63 else None
            idx = [x.date() for x in sub.index]
            E0 = dt.date(2000, 1, 1)
            keep = {}
            for j, (dd, cc) in enumerate(zip(idx, c)):
                keep[j if j >= len(c) - 260 else dd.isocalendar()[:2]] = (dd, cc)
            pts = sorted(keep.values())
            json.dump({"s": s, "d": [(dd - E0).days for dd, _ in pts], "c": [round(cc, 3) for _, cc in pts]}, open(f"data/mf/etf/{s}.json", "w"), separators=(",", ":"))
            rows.append({"s": s, "n": etfs[s]["fn"] or etfs[s]["n"], "u": etfs[s]["u"], "g": etfs[s]["g"], "ix": etfs[s]["ix"], "c": etfs[s]["code"], "px": round(c[-1], 2), "d": str(sub.index[-1])[:10], "chg": r(1), "r1m": r(21), "r6m": r(126),
                         "r1y": r(252), "r3y": r3, "vol": vol, "tv": tv, "y": [round(x, 2) for x in c[-120:]]})
        except Exception:
            continue
rows.sort(key=lambda x: -(x["tv"] or 0))
json.dump({"at": NOW, "rows": rows}, open("data/mf/etf.json", "w"), separators=(",", ":"))
log.append(f"etf.json: {len(rows)} ETFs with prices")
log.append("unclassified: " + "; ".join(f"{r['s']}={r['n']}" for r in rows if r["g"] == "Other")[:1500])
open("data/mf/etf_log.txt", "w").write(NOW + " UTC\n" + "\n".join(log) + "\n")
print("\n".join(log))
