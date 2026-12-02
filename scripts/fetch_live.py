"""Near-live prices from the Groww API, every 5 minutes in market hours.
Writes live.json (price, open, high, low, close per stock) and live_log.txt for the 'live' branch.
Log lines never contain prices, the token or the secret."""
import csv, datetime, json, os, sys, time, traceback

IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
OUT = os.environ.get("OUT", "/tmp/live_out")

# Groww index symbol -> NSE index name used by the heatmap (Groww lists 23 NSE indices with a live price)
GROWW_IDX = {"NIFTY": "Nifty 50", "BANKNIFTY": "Nifty Bank", "FINNIFTY": "Nifty Financial Services", "NIFTYIT": "Nifty IT",
             "NIFTYMIDSELECT": "Nifty Midcap Select", "NIFTYPVTBANK": "Nifty Private Bank", "NIFTYMETAL": "Nifty Metal",
             "NIFTYSMALLCAP250": "Nifty Smallcap 250", "NIFTYPHARMA": "Nifty Pharma", "NIFTYPSUBANK": "Nifty PSU Bank",
             "NIFTYMIDCAP150": "Nifty Midcap 150", "NIFTYSMALL": "Nifty Smallcap 100", "NIFTYMIDCAP": "Nifty Midcap 100",
             "NIFTYAUTO": "Nifty Auto", "NIFTYFMCG": "Nifty FMCG", "NIFTYCDTY": "Nifty Commodities", "NIFTYREALTY": "Nifty Realty",
             "NIFTY500": "Nifty 500", "NIFTYMEDIA": "Nifty Media", "MIDCAP50": "Nifty Midcap 50", "NIFTYTOTALMCAP": "Nifty Total Market",
             "NIFTY100": "Nifty 100", "INDIAVIX": "India VIX"}

def r2(v):
    try: return round(float(v), 2)
    except Exception: return None

def nse_indices():
    """NSE's own live index levels (the feed behind NSE's Market Watch page): ~139 indices, every one the heatmap shows.
    GitHub's servers can read it (checked with the NSE live probe). Returns {NSE index name: last level} or {} on failure."""
    try:
        import requests
        s = requests.Session()
        s.headers.update({"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
                          "Accept": "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9",
                          "Referer": "https://www.nseindia.com/market-data/live-market-indices"})
        for u in ("https://www.nseindia.com/", "https://www.nseindia.com/market-data/live-market-indices"):
            try: s.get(u, timeout=20)
            except Exception: pass
            time.sleep(1)
        for _ in range(3):
            r = s.get("https://www.nseindia.com/api/allIndices", timeout=25)
            if r.status_code == 200:
                out = {}
                for x in r.json().get("data", []):
                    nm, v = x.get("index"), r2(str(x.get("last", "")).replace(",", ""))
                    if nm and v: out[nm] = v
                return out
            time.sleep(3)
    except Exception as e:
        return {"__error__": type(e).__name__ + " " + str(e)[:100]}
    return {}

def shape(v, d=0):
    if isinstance(v, dict): return "{" + ", ".join(f"{k}: {shape(x, d + 1)}" for k, x in list(v.items())[:25]) + "}" if d < 2 else "{...}"
    if isinstance(v, (list, tuple)): return f"list[{len(v)}]" + (" of " + shape(v[0], d + 1) if v and d < 2 else "")
    return type(v).__name__

def main():
    now = datetime.datetime.now(IST); os.makedirs(OUT, exist_ok=True)
    force = os.environ.get("LIVE_FORCE") == "1"
    log = [f"Run (UTC): {datetime.datetime.utcnow():%Y-%m-%d %H:%M}"]
    mins = now.hour * 60 + now.minute
    if not force and (now.weekday() > 4 or mins < 9 * 60 + 10 or mins > 15 * 60 + 40):
        print("outside market hours, nothing to do"); sys.exit(0)
    key, sec = os.environ.get("GROWW_TOTP_TOKEN", ""), os.environ.get("GROWW_TOTP_SECRET", "")
    if not key or not sec:
        log.append("secrets missing"); return done(log, None)
    try:
        from growwapi import GrowwAPI
        import pyotp
        g = GrowwAPI(GrowwAPI.get_access_token(api_key=key, totp=pyotp.TOTP(sec).now()))
    except Exception as e:
        log.append("login FAILED: " + type(e).__name__ + " " + str(e)[:160].replace(key, "***").replace(sec, "***")); return done(log, None)
    syms = [r["symbol"] for r in csv.DictReader(open("data/universe.csv", encoding="utf-8-sig"))]
    names = ["NIFTY"] + syms
    ltp, ohlc, errs = {}, {}, 0
    for i in range(0, len(names), 50):
        part = tuple("NSE_" + s for s in names[i:i + 50])
        for store, fn in ((ltp, g.get_ltp), (ohlc, g.get_ohlc)):
            try: store.update(fn(segment=g.SEGMENT_CASH, exchange_trading_symbols=part))
            except Exception as e:
                errs += 1
                if errs <= 3: log.append(f"call failed: {type(e).__name__}: {str(e)[:120]}")
            time.sleep(0.15)
    ix = {}
    try:
        r_ = g.get_ltp(segment=g.SEGMENT_CASH, exchange_trading_symbols=tuple("NSE_" + k for k in GROWW_IDX))
        for k, nm in GROWW_IDX.items():
            v = r2(r_.get("NSE_" + k))
            if v is not None: ix[nm] = v
    except Exception as e:
        log.append(f"index prices failed: {type(e).__name__}: {str(e)[:120]}")
    stocks, miss = {}, []
    for s in syms:
        p = ltp.get("NSE_" + s); o = ohlc.get("NSE_" + s) or {}
        if p is None: miss.append(s); continue
        stocks[s] = [r2(p), r2(o.get("open")), r2(o.get("high")), r2(o.get("low")), r2(o.get("close"))]
    nf = ltp.get("NSE_NIFTY"); no = ohlc.get("NSE_NIFTY") or {}
    out = {"t": datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"), "n": [r2(nf), r2(no.get("open")), r2(no.get("high")), r2(no.get("low")), r2(no.get("close"))] if nf is not None else None, "s": stocks, "ix": ix}
    log.append(f"index prices (Groww): {len(ix)} of {len(GROWW_IDX)}")
    nx = nse_indices()
    if nx.get("__error__"): log.append("NSE index prices failed: " + nx["__error__"]); nx = {}
    elif not nx: log.append("NSE index prices: no data (blocked or closed)")
    gk = {k.lower(): k for k in ix}
    for nm, v in nx.items():
        ix[gk.get(nm.lower(), nm)] = v          # NSE level wins; keeps the spelling already used for the Groww key
    if nx: log.append(f"index prices (NSE): {len(nx)} indices; total in file {len(ix)}")
    log.append(f"stocks priced: {len(stocks)} of {len(syms)}; failed calls: {errs}")
    if miss: log.append("no price for: " + ", ".join(miss[:40]) + (" ..." if len(miss) > 40 else ""))
    # what does the OHLC 'close' mean? compare with our last end-of-day price (numbers only, no prices in the log)
    same = tot = 0
    for s in syms[:60]:
        try:
            eod = json.load(open(f"data/risk/{s}.json")).get("price"); c = stocks.get(s, [None] * 5)[4]
            if eod and c: tot += 1; same += abs(c / eod - 1) < 0.002
        except Exception: pass
    if tot: log.append(f"OHLC close equals our last end-of-day close for {same} of {tot} checked stocks")
    # detailed quote (volume, buy/sell quantity, 5-level depth) for the TOP_N most traded stocks: one call each
    TOP_N = int(os.environ.get("TOP_N", "100"))
    liq = []
    for s in syms:
        try: liq.append((json.load(open(f"data/risk/{s}.json"))["liquidity"]["avg_daily_value_3m_cr"] or 0, s))
        except Exception: pass
    liq.sort(reverse=True)
    top = [s for _, s in liq[:TOP_N] if s in stocks]
    def qty(x):
        try: return float(x.get("quantity", x.get("qty", 0))) if isinstance(x, dict) else float(x[1])
        except Exception: return 0.0
    qd, qerr = {}, 0
    for s in top:
        try:
            q = g.get_quote(exchange="NSE", segment=g.SEGMENT_CASH, trading_symbol=s)
            d = q.get("depth") or {}
            qd[s] = [int(q.get("volume") or 0), int(q.get("total_buy_quantity") or 0), int(q.get("total_sell_quantity") or 0),
                     int(sum(qty(x) for x in (d.get("buy") or []))), int(sum(qty(x) for x in (d.get("sell") or [])))]
        except Exception as e:
            qerr += 1
            if qerr <= 2: log.append(f"quote failed for {s}: {type(e).__name__}: {str(e)[:100]}")
        time.sleep(0.15)
    out["q"] = qd
    log.append(f"detailed quotes: {len(qd)} of {len(top)} stocks; failed {qerr}")
    if os.environ.get("PROBE") == "1":
        for tag, call in (("quote", lambda: g.get_quote(exchange="NSE", segment=g.SEGMENT_CASH, trading_symbol="RELIANCE")),):
            try:
                r_ = call(); log.append(f"{tag} reply fields: " + shape(r_))
                dd = (r_.get("depth") or {}).get("buy") or []
                if dd: log.append("depth level looks like: " + shape(dd[0]))
            except Exception as e: log.append(f"{tag} FAILED: {type(e).__name__}: {str(e)[:160]}")
    done(log, out if stocks else None)

def done(log, out):
    if out is not None:
        json.dump(out, open(f"{OUT}/live.json", "w"), separators=(",", ":"))
    open(f"{OUT}/live_log.txt", "w").write("\n".join(log) + "\n"); print("\n".join(log))

if __name__ == "__main__":
    try: main()
    except SystemExit: raise
    except Exception: done(["unexpected error:", traceback.format_exc()[-500:]], None)
