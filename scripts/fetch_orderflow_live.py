"""Live order flow: the same analysis as fetch_orderflow.py, re-run through the trading day for the most traded stocks.
Source: Groww API 5-minute candles (not exchange order-book data). Writes of/SYM.json, of.json and idx.json to OUT for the 'of-live' branch.
idx.json holds today's 5-minute index levels for the Market Overview index cards (and the heatmap fallback).
Env: TOP_N (default 100), LIVE_FORCE=1 (run outside market hours), OUT (default /tmp/of_out), GROWW_TOTP_TOKEN, GROWW_TOTP_SECRET.
The log never contains the token or the secret."""
import csv, datetime, json, os, sys, time
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__))))
from fetch_orderflow import analyse
import pandas as pd

IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
OUT = os.environ.get("OUT", "/tmp/of_out")

# idx.json name -> (Groww symbol, exchange). The first six are the cards on Market Overview; the rest feed the live heatmap.
GROWW_INDICES = {"Nifty 50": ("NIFTY", "NSE"), "Bank Nifty": ("BANKNIFTY", "NSE"), "Sensex": ("SENSEX", "BSE"),
                 "Nifty Midcap 150": ("NIFTYMIDCAP150", "NSE"), "Nifty Smallcap 250": ("NIFTYSMALLCAP250", "NSE"), "Nifty 500": ("NIFTY500", "NSE"),
                 "Nifty Financial Services": ("FINNIFTY", "NSE"), "Nifty IT": ("NIFTYIT", "NSE"), "Nifty Midcap Select": ("NIFTYMIDSELECT", "NSE"),
                 "Nifty Private Bank": ("NIFTYPVTBANK", "NSE"), "Nifty Metal": ("NIFTYMETAL", "NSE"), "Nifty Pharma": ("NIFTYPHARMA", "NSE"),
                 "Nifty PSU Bank": ("NIFTYPSUBANK", "NSE"), "Nifty Smallcap 100": ("NIFTYSMALL", "NSE"), "Nifty Midcap 100": ("NIFTYMIDCAP", "NSE"),
                 "Nifty Auto": ("NIFTYAUTO", "NSE"), "Nifty FMCG": ("NIFTYFMCG", "NSE"), "Nifty Commodities": ("NIFTYCDTY", "NSE"),
                 "Nifty Realty": ("NIFTYREALTY", "NSE"), "Nifty Media": ("NIFTYMEDIA", "NSE"), "Nifty Midcap 50": ("MIDCAP50", "NSE"),
                 "Nifty Total Market": ("NIFTYTOTALMCAP", "NSE"), "Nifty 100": ("NIFTY100", "NSE")}
# Yahoo is only the fallback for an index Groww does not return (e.g. Sensex, if Groww has no BSE index candles for this account)
NSE_ONLY = {"Nifty India FPI 150": "NIFTY INDIA FPI 150"}
YAHOO_FALLBACK = {"Sensex": "^BSESN"}


def login(log):
    key, sec = os.environ.get("GROWW_TOTP_TOKEN", ""), os.environ.get("GROWW_TOTP_SECRET", "")
    if not key or not sec:
        log.append("Groww secrets missing"); return None
    try:
        from growwapi import GrowwAPI
        import pyotp
        # one login per day: the token is kept in a file (restored by the workflow cache) and reused by every run
        tf = os.environ.get("GROWW_TOKEN_FILE", os.path.expanduser("~/.groww_token.json"))
        today = datetime.datetime.now(IST).strftime("%Y-%m-%d")
        try:
            t = json.load(open(tf))
            if t.get("d") == today and t.get("t"):
                log.append("Groww token reused"); return GrowwAPI(t["t"])
        except Exception:
            pass
        tok = GrowwAPI.get_access_token(api_key=key, totp=pyotp.TOTP(sec).now())
        try:
            os.makedirs(os.path.dirname(tf), exist_ok=True)
            json.dump({"d": today, "t": tok}, open(tf, "w")); os.chmod(tf, 0o600)
        except Exception:
            pass
        log.append("Groww new login")
        return GrowwAPI(tok)
    except Exception as e:
        log.append("Groww login FAILED: " + type(e).__name__ + " " + str(e)[:160].replace(key, "***").replace(sec, "***"))
        return None


def candles(g, sym, exch, now, days):
    """5-minute candles as a DataFrame (Open High Low Close Volume, Asia/Kolkata index) or None."""
    st = (now - datetime.timedelta(days=days)).strftime("%Y-%m-%d 09:15:00")
    en = now.strftime("%Y-%m-%d %H:%M:%S")
    last = None
    for attempt in range(3):
        try:
            r = g.get_historical_candle_data(trading_symbol=sym, exchange=exch, segment=g.SEGMENT_CASH, start_time=st, end_time=en, interval_in_minutes=5)
            c = r.get("candles") if isinstance(r, dict) else r
            if not c:
                return None
            d = pd.DataFrame([x[:6] + [None] * (6 - len(x[:6])) for x in c], columns=["T", "Open", "High", "Low", "Close", "Volume"])
            d.index = pd.to_datetime(d["T"], unit="s", utc=True).dt.tz_convert("Asia/Kolkata")
            d = d.drop(columns=["T"]).astype(float, errors="ignore")
            for k in ("Open", "High", "Low", "Close", "Volume"):
                d[k] = pd.to_numeric(d[k], errors="coerce")
            return d.sort_index()
        except Exception as e:
            last = e
            time.sleep(0.6 * (attempt + 1))
    raise last


def nse_intraday(name, index, now, log):
    """Intraday ticks for one NSE index that Groww does not carry (e.g. Nifty India FPI 150), reduced to 5-minute closes.
    Source: NSE index chart data. Needs a browser-like session; if NSE refuses this server the card keeps its daily view."""
    try:
        from curl_cffi import requests as cr
        s = cr.Session(impersonate="chrome124")
        s.get("https://www.nseindia.com/", timeout=30)
        r = s.get("https://www.nseindia.com/api/chart-databyindex?index=" + index.replace(" ", "%20") + "&indices=true",
                  headers={"Referer": "https://www.nseindia.com/get-quotes/equity"}, timeout=30)
        j = r.json()
        pts = j.get("grapthData") or []
        pc = j.get("closePrice")
        if not pts or not pc:
            raise ValueError("no ticks / no previous close")
        b = {}
        for ts, px in pts:
            w = datetime.datetime.utcfromtimestamp(ts / 1000.0)
            if not (9 <= w.hour <= 15):                      # real UTC epoch instead of IST-shifted
                w += datetime.timedelta(hours=5, minutes=30)
            m = w.hour * 60 + w.minute
            if 555 <= m <= 930:
                b[(w.date(), m - (m - 555) % 5)] = float(px)
        if not b:
            raise ValueError("no ticks in session")
        day = max(k[0] for k in b)
        ks = sorted(k for k in b if k[0] == day)
        if len(ks) < 3:
            raise ValueError("too few bars")
        return {"pc": round(float(pc), 2), "t": ["%02d:%02d" % (k[1] // 60, k[1] % 60) for k in ks], "y": [round(b[k], 2) for k in ks]}, str(day)
    except Exception as e:
        log.append(f"{name}: NSE intraday failed ({type(e).__name__} {str(e)[:60]})")
        return None, None


def fetch_indices(g, now, log):
    """Today's 5-minute index closes -> idx.json {"gen","d","idx":{name:{"pc","t","y"}}}."""
    out, bad, session = {}, [], ""
    for name, (sym, exch) in GROWW_INDICES.items():
        try:
            d = candles(g, sym, exch, now, 5)
            if d is None:
                raise ValueError("no candles")
            d = d.dropna(subset=["Close"])
            days = sorted(set(d.index.date)); lastd = days[-1]
            cur = d[[x == lastd for x in d.index.date]]
            pc = float(d[[x == days[-2] for x in d.index.date]]["Close"].iloc[-1]) if len(days) > 1 else None
            if pc is None or len(cur) < 3:
                raise ValueError("too few bars")
            out[name] = {"pc": round(pc, 2), "t": [t.strftime("%H:%M") for t in cur.index], "y": [round(float(v), 2) for v in cur["Close"]]}
            session = str(lastd)
        except Exception as e:
            bad.append(f"{name} ({type(e).__name__})")
        time.sleep(0.1)
    # Yahoo fallback for the few that Groww did not give
    miss = [n for n in YAHOO_FALLBACK if n not in out]
    if miss:
        try:
            import yfinance as yf
            for name in miss:
                d = yf.download(YAHOO_FALLBACK[name], period="5d", interval="5m", progress=False, auto_adjust=False, threads=False)
                if hasattr(d.columns, "levels"): d.columns = d.columns.get_level_values(0)
                d = d.dropna(subset=["Close"])
                if d.index.tz is not None: d.index = d.index.tz_convert("Asia/Kolkata")
                days = sorted(set(d.index.date)); lastd = days[-1]
                cur = d[[x == lastd for x in d.index.date]]
                if len(days) > 1 and len(cur) >= 3:
                    pc = float(d[[x == days[-2] for x in d.index.date]]["Close"].iloc[-1])
                    out[name] = {"pc": round(pc, 2), "t": [t.strftime("%H:%M") for t in cur.index], "y": [round(float(v), 2) for v in cur["Close"]]}
                    session = session or str(lastd); log.append(f"{name}: from Yahoo (Groww had none)")
        except Exception as e:
            log.append(f"Yahoo fallback failed: {type(e).__name__}")
    for nm, ix in NSE_ONLY.items():                       # indices Groww does not carry
        v, dd = nse_intraday(nm, ix, now, log)
        if v:
            out[nm] = v; session = session or dd; log.append(f"{nm}: from NSE ({len(v['y'])} bars)")
    if out:
        json.dump({"gen": datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M"), "d": session, "idx": out}, open(OUT + "/idx.json", "w"), separators=(",", ":"))
    log.append(f"Index charts: {len(out)} of {len(GROWW_INDICES)} ok; missing: {bad}")


def main():
    now = datetime.datetime.now(IST)
    mins = now.hour * 60 + now.minute
    if os.environ.get("LIVE_FORCE") != "1" and (now.weekday() > 4 or mins < 9 * 60 + 25 or mins > 15 * 60 + 45):
        print("outside market hours, nothing to do"); sys.exit(0)
    os.makedirs(OUT + "/of", exist_ok=True)
    TOP = int(os.environ.get("TOP_N", "100") or 100)
    syms = [r["symbol"] for r in csv.DictReader(open("data/universe.csv", newline="", encoding="utf-8-sig"))]
    liq = []
    for s in syms:
        try: liq.append((json.load(open(f"data/risk/{s}.json"))["liquidity"]["avg_daily_value_3m_cr"] or 0, s))
        except Exception: pass
    liq.sort(reverse=True)
    top = [s for _, s in liq[:TOP]] or syms[:TOP]
    ind = {}
    if os.path.exists("data/industry.csv"):
        for r in csv.DictReader(open("data/industry.csv", newline="", encoding="utf-8-sig")):
            ind[r["symbol"]] = r
    log = [f"Run (UTC): {datetime.datetime.utcnow():%Y-%m-%d %H:%M}", f"Stocks asked: {len(top)}", "Source: Groww 5-minute candles"]
    g = login(log)
    if g is None:
        open(OUT + "/of_log.txt", "w").write("\n".join(log) + "\n"); print("\n".join(log)); sys.exit(1)
    try:
        fetch_indices(g, now, log)
    except Exception as e:
        log.append(f"Index charts failed: {e!r}"[:200])
    rank, bad, delays = [], [], []

    def one(s):
        try:
            try:
                d = candles(g, s, "NSE", now, 8)
            except Exception:
                d = candles(g, s, "NSE", now, 4)      # in case the longer range is refused
            time.sleep(0.08)
            return s, d, None
        except Exception as e:
            return s, None, type(e).__name__

    errs = {}
    with ThreadPoolExecutor(max_workers=4) as ex:
        results = list(ex.map(one, top))
    for s, d, err in results:
        if err: errs[err] = errs.get(err, 0) + 1
        try:
            if d is None or not len(d):
                bad.append(s); continue
            last = d.index[-1].to_pydatetime()
            if last.date() == now.date():
                delays.append((now - last).total_seconds() / 60 - 5)   # bar stamp = bar start
            res = analyse(d)
            if not res:
                bad.append(s); continue
            res["s"] = s
            json.dump(res, open(f"{OUT}/of/{s}.json", "w"), separators=(",", ":"))
            i = ind.get(s, {})
            rank.append({"s": s, "px": res["px"], "chg": res["chg"], "score": res["score"], "bias": res["bias"], "net": res["net"],
                         "zone": res["zone"], "rr": res["rr"], "vwap": res["vwap"], "dr": res["dr"], "rv": res["rv"],
                         "m": i.get("macro", ""), "sec": i.get("sector", "")})
        except Exception:
            bad.append(s)
    if rank:
        last = max(r_["d"] for r_ in (json.load(open(f"{OUT}/of/{r['s']}.json")) for r in rank[:5]))
        json.dump({"gen": datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M"), "last_date": last, "stocks": rank},
                  open(OUT + "/of.json", "w"), separators=(",", ":"))
    log.append(f"Analysed {len(rank)} of {len(top)}; failed {len(bad)} {bad[:15]}")
    if errs: log.append(f"Call errors by type: {errs}")
    if delays:
        delays.sort()
        log.append(f"Newest 5-minute bar is from today for {len(delays)} stocks; delay behind the clock (minutes): "
                   f"min {delays[0]:.0f}, median {delays[len(delays)//2]:.0f}, max {delays[-1]:.0f}")
    else:
        log.append("No stock has a bar from today (market closed, holiday, or no intraday bars yet)")
    open(OUT + "/of_log.txt", "w").write("\n".join(log) + "\n")
    print("\n".join(log))


if __name__ == "__main__":
    main()
