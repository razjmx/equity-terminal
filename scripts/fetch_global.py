"""Global indices, currencies, commodities, gold and silver in rupees, bond yields, and Indian REITs / InvITs -> data/glob/global.json and data/glob/reits.json
Source: Yahoo Finance (daily prices) and FRED (India 10-year government bond yield, monthly). One short sparkline (about 120 days) per item."""
import json, os, io, datetime as dt
import pandas as pd
import yfinance as yf
import requests

os.makedirs("data/glob", exist_ok=True)
NOW = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M")
GROUPS = {
 "Indices": [("^NSEI", "Nifty 50"), ("^BSESN", "Sensex"), ("^NSEBANK", "Bank Nifty"), ("^GSPC", "S&P 500"), ("^IXIC", "Nasdaq"), ("^DJI", "Dow Jones"),
             ("^RUT", "Russell 2000"), ("^VIX", "VIX (US fear index)"), ("^FTSE", "FTSE 100 (UK)"), ("^GDAXI", "DAX (Germany)"), ("^FCHI", "CAC 40 (France)"),
             ("^N225", "Nikkei 225 (Japan)"), ("^HSI", "Hang Seng (Hong Kong)"), ("000001.SS", "Shanghai Composite"), ("^KS11", "KOSPI (Korea)"),
             ("^TWII", "Taiwan Weighted"), ("^AXJO", "ASX 200 (Australia)")],
 "Currencies": [("USDINR=X", "US dollar / rupee"), ("EURINR=X", "Euro / rupee"), ("GBPINR=X", "Pound / rupee"), ("JPYINR=X", "Yen / rupee"),
                ("AEDINR=X", "Dirham / rupee"), ("DX-Y.NYB", "US dollar index"), ("EURUSD=X", "Euro / dollar"), ("GBPUSD=X", "Pound / dollar"),
                ("USDJPY=X", "Dollar / yen"), ("USDCNY=X", "Dollar / yuan")],
 "Commodities": [("GC=F", "Gold (USD / oz)"), ("SI=F", "Silver (USD / oz)"), ("CL=F", "WTI crude (USD / bbl)"), ("BZ=F", "Brent crude (USD / bbl)"),
                 ("NG=F", "Natural gas (USD / mmBtu)"), ("HG=F", "Copper (USD / lb)"), ("PL=F", "Platinum (USD / oz)"), ("ZW=F", "Wheat (US cents / bushel)")],
 "Yields": [("^IRX", "US 13-week T-bill"), ("^FVX", "US 5-year"), ("^TNX", "US 10-year"), ("^TYX", "US 30-year")],
}
REITS = [("EMBASSY", "Embassy Office Parks REIT", "REIT"), ("MINDSPACE", "Mindspace Business Parks REIT", "REIT"), ("BIRET", "Brookfield India REIT", "REIT"),
         ("NXST", "Nexus Select Trust", "REIT"), ("KRT", "Knowledge Realty Trust", "REIT"),
         ("INDIGRID", "IndiGrid InvIT", "InvIT"), ("PGINVIT", "PowerGrid InvIT", "InvIT"), ("IRBINVIT", "IRB InvIT Fund", "InvIT"),
         ("CUBEINVIT", "Cube Highways InvIT", "InvIT"), ("HIGHWAYS", "Highways Infrastructure Trust", "InvIT"), ("ENERGYTRUST", "Energy Infrastructure Trust", "InvIT"),
         ("TRUINVIT", "Intelligent Supply Chain InvIT", "InvIT"), ("NHAI", "NHAI InvIT", "InvIT"), ("BHARTIINV", "Bharti Hexacom/Airtel InvIT", "InvIT"), ("SIFYINFRA", "Sify Infinit Spaces", "InvIT")]
log = []


def pack(close, name, sym, extra=None):
    close = close.dropna()
    if len(close) < 2:
        return None
    c = [float(x) for x in close.values]
    d = [str(x)[:10] for x in close.index]
    r = lambda k: round((c[-1] / c[-1 - k] - 1) * 100, 2) if len(c) > k and c[-1 - k] else None
    k1 = sum(1 for x in d if x <= f"{int(d[-1][:4]) - 1}{d[-1][4:]}")          # closes up to the same date last year
    y1 = round((c[-1] / c[k1 - 1] - 1) * 100, 2) if k1 and c[k1 - 1] else None
    hi, lo = max(c[-252:]), min(c[-252:])
    o = {"s": sym, "n": name, "px": round(c[-1], 4), "d": d[-1], "chg": r(1), "r1w": r(5), "r1m": r(21), "r3m": r(63), "r1y": y1,
         "hi": round(hi, 4), "lo": round(lo, 4), "y": [round(x, 4) for x in c[-120:]]}
    if extra: o.update(extra)
    return o


def hist(tickers):
    out = {}
    for i in range(0, len(tickers), 20):
        b = tickers[i:i + 20]
        try:
            data = yf.download(b, period="2y", auto_adjust=False, group_by="ticker", threads=True, progress=False)
            for t in b:
                try:
                    sub = data[t] if isinstance(data.columns, pd.MultiIndex) else data
                    s = sub["Close"].dropna()
                    if len(s): out[t] = s
                except Exception: pass
        except Exception as e:
            log.append(f"batch error {e!r}"[:120])
        for t in b:
            if t not in out:
                try:
                    s = yf.Ticker(t).history(period="2y", auto_adjust=False)["Close"].dropna()
                    if len(s): out[t] = s
                except Exception: pass
    return out


allt = [t for g in GROUPS.values() for t, _ in g] + ["GOLDBEES.NS", "SILVERBEES.NS"]
H = hist(allt)
res = {"at": NOW, "groups": {}}
for g, items in GROUPS.items():
    rows = []
    for t, n in items:
        if t in H:
            o = pack(H[t].copy(), n, t)
            if o: rows.append(o)
        else:
            log.append(f"no data: {t}")
    res["groups"][g] = rows
# gold and silver in rupees: international price converted at today's USD/INR, before import duty, GST and local premium
fx = H.get("USDINR=X")
try:
    gold = (H["GC=F"] * fx / 31.1035 * 10).dropna()
    silver = (H["SI=F"] * fx / 31.1035 * 1000).dropna()
    res["groups"]["Gold and silver in rupees"] = [pack(gold, "Gold, rupees per 10 g (international parity)", "GOLD_INR"), pack(silver, "Silver, rupees per kg (international parity)", "SILVER_INR")]
    for t, n in (("GOLDBEES.NS", "Gold BeES ETF (NSE)"), ("SILVERBEES.NS", "Silver BeES ETF (NSE)")):
        if t in H:
            res["groups"]["Gold and silver in rupees"].append(pack(H[t], n, t))
    res["groups"]["Gold and silver in rupees"] = [x for x in res["groups"]["Gold and silver in rupees"] if x]
    res["gold_note"] = "International price converted at the day's dollar/rupee rate. Indian retail and MCX prices are higher because of import duty, GST and local premium."
except Exception as e:
    log.append(f"gold in rupees failed: {e!r}"[:120])
# India 10-year yield (monthly, OECD via FRED)
try:
    r = requests.get("https://fred.stlouisfed.org/graph/fredgraph.csv?id=INDIRLTLT01STM", timeout=30)
    df = pd.read_csv(io.StringIO(r.text)).dropna()
    df.columns = ["d", "v"]; df = df.tail(60)
    res["india10y"] = {"d": df["d"].tolist(), "v": [round(float(x), 2) for x in df["v"]], "note": "Monthly average yield on 10-year Indian government bonds (OECD, via FRED). Daily yields are published by CCIL and the RBI."}
except Exception as e:
    log.append(f"india 10y failed: {e!r}"[:120])
json.dump(res, open("data/glob/global.json", "w"), separators=(",", ":"))

# REITs and InvITs
tick = [s + ".NS" for s, _, _ in REITS]
H2 = hist(tick)
rows = []
for s, n, k in REITS:
    t = s + ".NS"
    if t not in H2:
        log.append(f"reit no data: {s}")
        continue
    info = {}
    try: info = yf.Ticker(t).info or {}
    except Exception: pass
    dy = info.get("dividendYield")
    o = pack(H2[t], n, s, {"k": k, "dy": round(dy if dy and dy > 1 else (dy or 0) * 100, 2) if dy else None,
                           "mc": round(info["marketCap"] / 1e7, 0) if info.get("marketCap") else None})
    if o: rows.append(o)
json.dump({"at": NOW, "rows": rows}, open("data/glob/reits.json", "w"), separators=(",", ":"))
open("data/glob/log.txt", "w").write(NOW + " UTC\n" + "\n".join(log) + f"\nglobal groups: { {k: len(v) for k, v in res['groups'].items()} }\nreits: {len(rows)}\n")
print(open("data/glob/log.txt").read())
