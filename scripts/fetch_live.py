"""Near-live prices from the Groww API, every 5 minutes in market hours.
Writes live.json (price, open, high, low, close per stock) and live_log.txt for the 'live' branch.
Log lines never contain prices, the token or the secret."""
import csv, datetime, json, os, sys, time, traceback

IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
OUT = os.environ.get("OUT", "/tmp/live_out")

def r2(v):
    try: return round(float(v), 2)
    except Exception: return None

def shape(v, d=0):
    if isinstance(v, dict): return "{" + ", ".join(f"{k}: {shape(x, d + 1)}" for k, x in list(v.items())[:25]) + "}" if d < 2 else "{...}"
    if isinstance(v, (list, tuple)): return f"list[{len(v)}]" + (" of " + shape(v[0], d + 1) if v and d < 2 else "")
    return type(v).__name__

def retry(fn, *a, **kw):
    # Groww refuses calls that come too fast ("Rate limit has breached"): wait a little and try again, up to 4 times
    for k in range(4):
        try: return fn(*a, **kw)
        except Exception as e:
            if k == 3 or "rate limit" not in str(e).lower(): raise
            time.sleep(2 * (k + 1))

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
        # one login per day: the token is kept in a file (restored by the workflow cache, shared with Order flow live) and reused
        tf = os.environ.get("GROWW_TOKEN_FILE", os.path.expanduser("~/.groww_token.json"))
        td = now.strftime("%Y-%m-%d"); g = None
        try:
            t = json.load(open(tf))
            if t.get("d") == td and t.get("t"):
                g = GrowwAPI(t["t"]); log.append("Groww token reused")
        except Exception:
            pass
        if g is None:
            tok = GrowwAPI.get_access_token(api_key=key, totp=pyotp.TOTP(sec).now())
            try:
                os.makedirs(os.path.dirname(tf), exist_ok=True)
                json.dump({"d": td, "t": tok}, open(tf, "w")); os.chmod(tf, 0o600)
            except Exception:
                pass
            g = GrowwAPI(tok); log.append("Groww new login")
    except Exception as e:
        log.append("login FAILED: " + type(e).__name__ + " " + str(e)[:160].replace(key, "***").replace(sec, "***")); return done(log, None)
    # Tier 1 (every run, 5 minutes): the 750-stock universe plus the 250 most traded stocks outside it = top 1000.
    # Tier 2 (every 15 minutes): all other listed stocks. Between those runs their last prices are carried over from the previous file.
    top750 = [r["symbol"] for r in csv.DictReader(open("data/universe.csv", encoding="utf-8-sig"))]
    try: allr = [r["symbol"] for r in csv.DictReader(open("data/universe_all.csv", encoding="utf-8-sig"))]
    except Exception: allr = []
    have = set(top750)
    def adv(s):
        try: return json.load(open(f"data/risk/{s}.json"))["liquidity"]["avg_daily_value_3m_cr"] or 0
        except Exception: return 0
    ext = sorted([s for s in allr if s not in have], key=adv, reverse=True)
    TIER1 = int(os.environ.get("TIER1", "1000")); REST_EVERY = int(os.environ.get("REST_EVERY", "15"))
    fast = top750 + ext[:max(0, TIER1 - len(top750))]; rest = ext[max(0, TIER1 - len(top750)):]
    prev = {}
    try: prev = json.load(open("/tmp/prev_live.json"))
    except Exception: pass
    prevs = prev.get("s") or {}
    fresh_prev = bool(prevs) and bool(prev.get("tr"))
    try: tr_age = (datetime.datetime.utcnow() - datetime.datetime.strptime(prev.get("tr", ""), "%Y-%m-%dT%H:%M:%SZ")).total_seconds() / 60
    except Exception: tr_age = 9999
    slow_tick = force or (now.minute % REST_EVERY) < 5 or not fresh_prev or tr_age >= REST_EVERY + 4
    syms = fast + (rest if slow_tick else [])
    log.append(f"tier 1: {len(fast)} stocks every run; tier 2: {len(rest)} stocks, {'refreshed now' if slow_tick else 'carried over from the last refresh'}")
    names = ["NIFTY"] + syms
    ltp, ohlc, errs = {}, {}, 0
    for i in range(0, len(names), 50):
        part = tuple("NSE_" + s for s in names[i:i + 50])
        for store, fn in ((ltp, g.get_ltp), (ohlc, g.get_ohlc)):
            try: store.update(retry(fn, segment=g.SEGMENT_CASH, exchange_trading_symbols=part))
            except Exception as e:
                errs += 1
                if errs <= 3: log.append(f"call failed: {type(e).__name__}: {str(e)[:120]}")
            time.sleep(0.15)
    stocks, miss = {}, []
    for s in syms:
        p = ltp.get("NSE_" + s); o = ohlc.get("NSE_" + s) or {}
        if p is None: miss.append(s); continue
        stocks[s] = [r2(p), r2(o.get("open")), r2(o.get("high")), r2(o.get("low")), r2(o.get("close"))]
    if not slow_tick:
        for s_ in rest:
            if s_ in prevs: stocks[s_] = prevs[s_]
    nf = ltp.get("NSE_NIFTY"); no = ohlc.get("NSE_NIFTY") or {}
    out = {"t": datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"), "n": [r2(nf), r2(no.get("open")), r2(no.get("high")), r2(no.get("low")), r2(no.get("close"))] if nf is not None else None, "s": stocks, "tr": (datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ") if slow_tick else prev.get("tr"))}
    log.append(f"stocks priced: {len(stocks)} of {len(fast) + len(rest)}; failed calls: {errs}")
    if miss: log.append("no price for: " + ", ".join(miss[:40]) + (" ..." if len(miss) > 40 else ""))
    # what does the OHLC 'close' mean? compare with our last end-of-day price (numbers only, no prices in the log)
    same = tot = 0
    for s in top750[:60]:
        try:
            eod = json.load(open(f"data/risk/{s}.json")).get("price"); c = stocks.get(s, [None] * 5)[4]
            if eod and c: tot += 1; same += abs(c / eod - 1) < 0.002
        except Exception: pass
    if tot: log.append(f"OHLC close equals our last end-of-day close for {same} of {tot} checked stocks")
    # detailed quote (volume, buy/sell quantity, 5-level depth) for the TOP_N most traded stocks: one call each
    TOP_N = int(os.environ.get("TOP_N", "100"))
    liq = []
    for s in top750:
        try: liq.append((json.load(open(f"data/risk/{s}.json"))["liquidity"]["avg_daily_value_3m_cr"] or 0, s))
        except Exception: pass
    liq.sort(reverse=True)
    top = [s for _, s in liq[:TOP_N] if s in stocks]
    def qty(x):
        try: return float(x.get("quantity", x.get("qty", 0))) if isinstance(x, dict) else float(x[1])
        except Exception: return 0.0
    qd, qerr = {}, 0
    today = now.strftime("%Y-%m-%d")
    cc = {k: v for k, v in (prev.get("c") or {}).items() if isinstance(v, list) and len(v) > 2 and v[2] == today}   # circuit limits, set before the open, so they hold all day
    ROT = int(os.environ.get("CIRCUIT_ROT", "150"))
    todo = [x for x in fast + rest if x in stocks and x not in set(top) and x not in cc][:ROT]
    def lt(x):
        try:
            v = int(x or 0)
            return v // 1000 if v > 10 ** 11 else v
        except Exception: return 0
    for s in top + todo:
        try:
            q = retry(g.get_quote, exchange="NSE", segment=g.SEGMENT_CASH, trading_symbol=s)
            if q.get("upper_circuit_limit") is not None and q.get("lower_circuit_limit") is not None:
                cc[s] = [r2(q.get("upper_circuit_limit")), r2(q.get("lower_circuit_limit")), today]
            if s in set(top):
                d = q.get("depth") or {}
                qd[s] = [int(q.get("volume") or 0), int(q.get("total_buy_quantity") or 0), int(q.get("total_sell_quantity") or 0),
                         int(sum(qty(x) for x in (d.get("buy") or []))), int(sum(qty(x) for x in (d.get("sell") or []))), lt(q.get("last_trade_time"))]
        except Exception as e:
            qerr += 1
            if qerr <= 2: log.append(f"quote failed for {s}: {type(e).__name__}: {str(e)[:100]}")
        time.sleep(0.25)
    out["c"] = cc
    log.append(f"circuit limits known for {len(cc)} stocks ({len(todo)} fetched this run)")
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
