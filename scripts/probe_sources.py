"""Which public data feeds can GitHub's servers read? Tries NSE (FII/DII, IPOs, deals, insider, corporate actions, F&O, REIT/InvIT),
AMFI (mutual fund NAV) and Yahoo (gold, currency, world indices). Writes only a short report to data/sources_probe_log.txt. Nothing else is saved."""
import time, datetime as dt, requests
H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
     "Accept": "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9", "Referer": "https://www.nseindia.com/"}
log = []
s = requests.Session(); s.headers.update(H)
for u in ("https://www.nseindia.com/", "https://www.nseindia.com/market-data/live-equity-market"):
    try: r = s.get(u, timeout=25); log.append(f"warm-up {u}: HTTP {r.status_code}, cookies {len(s.cookies)}")
    except Exception as e: log.append(f"warm-up {u}: {e!r}"[:160])
    time.sleep(1.5)

def shape(r):
    try:
        j = r.json()
        if isinstance(j, list): return f"list of {len(j)}; keys {sorted(j[0].keys())[:10] if j and isinstance(j[0], dict) else ''}"
        if isinstance(j, dict):
            ks = list(j.keys())[:8]; parts = []
            for k in ks:
                v = j[k]
                parts.append(f"{k}[{len(v)}]" if isinstance(v, (list, dict)) else k)
            return "dict " + ", ".join(parts)
    except Exception:
        return "not json: " + r.text[:80].replace("\n", " ")
    return ""

NSE = {
 "FII/DII daily cash flow": "https://www.nseindia.com/api/fiidiiTradeReact",
 "IPO current issues": "https://www.nseindia.com/api/ipo-current-issue",
 "IPO upcoming": "https://www.nseindia.com/api/all-upcoming-issues?category=ipo",
 "IPO past issues": "https://www.nseindia.com/api/public-past-issues",
 "Bulk and block deals": "https://www.nseindia.com/api/snapshot-capital-market-largedeal",
 "Insider trading (PIT)": "https://www.nseindia.com/api/corporates-pit?index=equities",
 "Corporate actions": "https://www.nseindia.com/api/corporates-corporateActions?index=equities",
 "Option chain NIFTY": "https://www.nseindia.com/api/option-chain-indices?symbol=NIFTY",
 "F&O lot sizes (archive)": "https://nsearchives.nseindia.com/content/fo/fo_mktlots.csv",
 "Bulk deals csv (archive)": "https://nsearchives.nseindia.com/content/equities/bulk.csv",
 "Block deals csv (archive)": "https://nsearchives.nseindia.com/content/equities/block.csv",
 "Market breadth / advances declines": "https://www.nseindia.com/api/market-data-pre-open?key=ALL",
 "REIT / InvIT list (equity master)": "https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv",
 "G-Sec / bonds on NSE": "https://www.nseindia.com/api/liveBonds-traded-on-cm?bondType=gsec",
}
log.append("--- NSE ---")
for name, u in NSE.items():
    try:
        r = s.get(u, timeout=30)
        info = shape(r) if "/api/" in u else f"{len(r.content)} bytes; first line: {r.text[:90].splitlines()[0] if r.text else ''}"
        log.append(f"{name}: HTTP {r.status_code}, {len(r.content)} bytes | {info if r.status_code == 200 else r.text[:80].replace(chr(10), ' ')}")
    except Exception as e: log.append(f"{name}: {e!r}"[:200])
    time.sleep(1.5)
# F&O bhavcopy, last few weekdays
d = dt.date.today(); tried = 0
while tried < 5:
    d -= dt.timedelta(days=1)
    if d.weekday() > 4: continue
    tried += 1
    u = f"https://nsearchives.nseindia.com/content/fo/BhavCopy_NSE_FO_0_0_0_{d:%Y%m%d}_F_0000.csv.zip"
    try:
        r = s.get(u, timeout=30); log.append(f"F&O bhavcopy {d}: HTTP {r.status_code}, {len(r.content)} bytes")
        if r.status_code == 200: break
    except Exception as e: log.append(f"F&O bhavcopy {d}: {e!r}"[:160])
    time.sleep(1.5)
log.append("--- AMFI ---")
try:
    r = requests.get("https://www.amfiindia.com/spages/NAVAll.txt", headers={"User-Agent": H["User-Agent"]}, timeout=40)
    lines = r.text.splitlines(); log.append(f"AMFI NAVAll: HTTP {r.status_code}, {len(r.content)} bytes, {len(lines)} lines; sample: {lines[1][:80] if len(lines) > 1 else ''}")
except Exception as e: log.append(f"AMFI NAVAll: {e!r}"[:200])
log.append("--- Yahoo (yfinance) ---")
try:
    import yfinance as yf
    for name, t in (("USD/INR", "USDINR=X"), ("Gold futures", "GC=F"), ("Brent crude", "BZ=F"), ("S&P 500", "^GSPC"), ("Nikkei", "^N225"),
                    ("Gold ETF NSE", "GOLDBEES.NS"), ("US stock", "AAPL"), ("Dollar index", "DX-Y.NYB"), ("US 10Y yield", "^TNX"), ("India 10Y proxy", "IN10YT=RR")):
        try:
            h = yf.Ticker(t).history(period="5d")
            log.append(f"{name} ({t}): {len(h)} rows, last close {round(float(h['Close'].iloc[-1]), 2) if len(h) else 'none'}")
        except Exception as e: log.append(f"{name} ({t}): {e!r}"[:120])
except Exception as e: log.append(f"yfinance: {e!r}"[:200])
open("data/sources_probe_log.txt", "w").write("\n".join(log) + "\n")
print("\n".join(log))
