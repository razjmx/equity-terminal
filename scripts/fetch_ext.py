"""Standard-coverage data for the extended stock list (data/universe_ext.csv): ONE small file per stock -> data/ext/SYM.json
Each file holds: key facts and ratios (Yahoo info), about 2 years of daily close + volume, a few annual and quarterly statement lines.
MODE=full    (default) fetch everything for each stock (about 3 to 4 Yahoo calls per stock, slow, run weekly)
MODE=prices  only refresh the price history of stocks that already have a file (fast, run daily)
ONLY_NEW=1   in full mode, skip stocks that already have a file
START / END  optional slice of the list, to split a long run in parts
Also writes data/ext_status.csv and data/ext_index.json (one compact line per stock for search and lists)."""
import json
import os
import time
from datetime import datetime, timezone

import pandas as pd
import yfinance as yf

MODE = os.environ.get("MODE", "full")
ONLY_NEW = os.environ.get("ONLY_NEW", "") in ("1", "true", "True")
START = int(os.environ.get("START", "0") or 0)
END = int(os.environ.get("END", "0") or 0)
DAYS = 520          # about 2 years of trading days
CHUNK = 25
OUT = "data/ext"
os.makedirs(OUT, exist_ok=True)

uni = pd.read_csv("data/universe_ext.csv")
uni = uni[~uni["symbol"].astype(str).str.startswith("DUMMY")].reset_index(drop=True)
if END:
    uni = uni.iloc[START:END]
elif START:
    uni = uni.iloc[START:]
rows = list(uni.itertuples())

INFO = ["sector", "industry", "marketCap", "sharesOutstanding", "currentPrice", "previousClose", "beta", "trailingPE",
        "priceToBook", "bookValue", "trailingEps", "dividendYield", "fiftyTwoWeekHigh", "fiftyTwoWeekLow", "returnOnEquity",
        "returnOnAssets", "profitMargins", "operatingMargins", "debtToEquity", "revenueGrowth", "earningsGrowth", "enterpriseValue"]
INC = {"rev": ["Total Revenue", "Operating Revenue"], "ebitda": ["EBITDA", "Normalized EBITDA"], "ebit": ["EBIT", "Operating Income"],
       "ni": ["Net Income", "Net Income Common Stockholders"], "eps": ["Diluted EPS", "Basic EPS"]}
BAL = {"assets": ["Total Assets"], "debt": ["Total Debt"], "eq": ["Stockholders Equity", "Common Stock Equity"],
       "cash": ["Cash And Cash Equivalents", "Cash Cash Equivalents And Short Term Investments"]}
CF = {"cfo": ["Operating Cash Flow", "Cash Flow From Continuing Operating Activities"], "capex": ["Capital Expenditure"], "fcf": ["Free Cash Flow"]}


def num(v):
    try:
        if v is None or pd.isna(v):
            return None
        return round(float(v), 4)
    except Exception:
        return None


def block(df, spec, n):
    """last n columns (periods) of a statement as {key: [values newest first]} plus the period labels"""
    if df is None or getattr(df, "empty", True):
        return None
    cols = list(df.columns)[:n]
    out = {"p": [str(c)[:10] for c in cols]}
    for k, names in spec.items():
        for nm in names:
            if nm in df.index:
                out[k] = [num(df.loc[nm, c]) for c in cols]
                break
    return out


def history(sym_yahoo):
    try:
        h = yf.Ticker(sym_yahoo).history(period="2y", auto_adjust=False)
        return pack_px(h)
    except Exception:
        return None


def pack_px(h):
    if h is None or h.empty or "Close" not in h:
        return None
    h = h.dropna(subset=["Close"]).tail(DAYS)
    if h.empty:
        return None
    idx = pd.DatetimeIndex(h.index).tz_localize(None) if getattr(h.index, "tz", None) is not None else pd.DatetimeIndex(h.index)
    return {"d": [d.strftime("%Y-%m-%d") for d in idx], "c": [round(float(x), 2) for x in h["Close"]],
            "v": [int(x) if pd.notna(x) else 0 for x in h.get("Volume", pd.Series([0] * len(h)))]}


def load(sym):
    p = f"{OUT}/{sym}.json"
    if os.path.exists(p):
        try:
            return json.load(open(p))
        except Exception:
            return None
    return None


def save(sym, d):
    json.dump(d, open(f"{OUT}/{sym}.json", "w"), separators=(",", ":"))


def full(r):
    s = yf.Ticker(r.yahoo)
    info = {}
    try:
        info = s.info or {}
    except Exception:
        pass
    d = {"s": r.symbol, "n": r.company, "isin": r.isin, "series": getattr(r, "series", ""), "listed": getattr(r, "listed", ""),
         "at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M"),
         "info": {k: num(info.get(k)) if not isinstance(info.get(k), str) else info.get(k) for k in INFO}}
    d["px"] = history(r.yahoo)
    for key, attr, spec, n in [("inc", "financials", INC, 5), ("qinc", "quarterly_financials", INC, 8),
                               ("bal", "balance_sheet", BAL, 5), ("cf", "cashflow", CF, 5)]:
        try:
            d[key] = block(getattr(s, attr), spec, n)
        except Exception:
            d[key] = None
    return d


def refresh_prices(batch):
    """batch: list of rows that already have a file"""
    tick = [r.yahoo for r in batch]
    try:
        data = yf.download(tick, period="1mo", auto_adjust=False, group_by="ticker", threads=True, progress=False)
    except Exception as e:
        print("batch error:", str(e)[:120])
        return 0
    n = 0
    for r in batch:
        try:
            sub = data[r.yahoo] if isinstance(data.columns, pd.MultiIndex) else data
            new = pack_px(sub.dropna(how="all"))
            old = load(r.symbol)
            if not new or not old:
                continue
            px = old.get("px") or {"d": [], "c": [], "v": []}
            keep = [i for i, d in enumerate(px["d"]) if d < new["d"][0]]
            px = {k: [px[k][i] for i in keep] + new[k] for k in ("d", "c", "v")}
            px = {k: v[-DAYS:] for k, v in px.items()}
            old["px"] = px
            old["at_px"] = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M")
            save(r.symbol, old)
            n += 1
        except Exception:
            continue
    return n


status = []
if MODE == "prices":
    have = [r for r in rows if os.path.exists(f"{OUT}/{r.symbol}.json")]
    done = 0
    for i in range(0, len(have), CHUNK):
        done += refresh_prices(have[i:i + CHUNK])
        time.sleep(1)
    print(f"prices refreshed for {done} of {len(have)} stocks")
else:
    for n, r in enumerate(rows, 1):
        if ONLY_NEW and os.path.exists(f"{OUT}/{r.symbol}.json"):
            continue
        try:
            d = full(r)
            ok = bool(d.get("px")) or bool(d.get("inc"))
            if ok:
                save(r.symbol, d)
            status.append({"symbol": r.symbol, "ok": ok, "px": len((d.get("px") or {}).get("c", [])), "has_inc": bool(d.get("inc")), "error": "" if ok else "no data"})
        except Exception as e:
            status.append({"symbol": r.symbol, "ok": False, "px": 0, "has_inc": False, "error": str(e)[:120]})
        if n % 50 == 0:
            print(f"{n}/{len(rows)} done", flush=True)
        time.sleep(1.0)
    st = pd.DataFrame(status)
    if len(st):
        if os.path.exists("data/ext_status.csv"):
            prev = pd.read_csv("data/ext_status.csv")
            st = pd.concat([prev[~prev["symbol"].isin(st["symbol"])], st], ignore_index=True)
        st.to_csv("data/ext_status.csv", index=False)
        print("fetched OK:", int(st["ok"].sum()), "of", len(st), "| failed:", st.loc[~st["ok"], "symbol"].tolist()[:40])

# compact index of every stock that has a file: one list for search and tables
idx = []
for f in sorted(os.listdir(OUT)):
    if not f.endswith(".json"):
        continue
    try:
        d = json.load(open(f"{OUT}/{f}"))
    except Exception:
        continue
    i, px = d.get("info") or {}, d.get("px") or {}
    c = px.get("c") or []
    idx.append({"s": d.get("s"), "n": d.get("n"), "ind": i.get("industry") or i.get("sector") or "", "px": c[-1] if c else None,
                "chg": round((c[-1] / c[-2] - 1) * 100, 2) if len(c) > 1 and c[-2] else None, "mc": i.get("marketCap"),
                "pe": i.get("trailingPE"), "pb": i.get("priceToBook"), "ser": d.get("series")})
json.dump(idx, open("data/ext_index.json", "w"), separators=(",", ":"))
print("ext_index.json:", len(idx), "stocks")
