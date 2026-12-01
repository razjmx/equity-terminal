"""Groww API probe (run by hand): can Groww give us (1) live levels for NSE indices and (2) 5-minute candles?
Writes data/groww_probe_log.txt: index names found, which ones return a last price, candle counts and errors.
No token and no secret is written. Prices are not logged except a rounded last level for a few indices."""
import datetime, os, time, traceback

LOG = ["Run (UTC): " + datetime.datetime.utcnow().strftime("%Y-%m-%d %H:%M")]
def w(x): LOG.append(str(x))
def finish():
    os.makedirs("data", exist_ok=True)
    open("data/groww_probe_log.txt", "w").write("\n".join(LOG) + "\n"); print("\n".join(LOG))

def main():
    key, sec = os.environ.get("GROWW_TOTP_TOKEN", ""), os.environ.get("GROWW_TOTP_SECRET", "")
    if not key or not sec:
        w("secrets missing"); return
    try:
        from growwapi import GrowwAPI
        import pyotp
        g = GrowwAPI(GrowwAPI.get_access_token(api_key=key, totp=pyotp.TOTP(sec).now()))
        w("login: ok")
    except Exception as e:
        w("login FAILED: " + type(e).__name__ + " " + str(e)[:160].replace(key, "***").replace(sec, "***")); return
    # 1. instrument list: which indices exist?
    idx = []
    try:
        df = g.get_all_instruments()
        w("instrument columns: " + ", ".join(map(str, df.columns)))
        for c in ("instrument_type", "segment", "exchange"):
            if c in df.columns: w(f"{c} values: " + str(df[c].value_counts().head(12).to_dict()))
        m = df["instrument_type"].astype(str).str.upper().isin(["IDX", "INDEX"]) if "instrument_type" in df.columns else None
        if m is not None:
            sub = df[m]
            if "exchange" in sub.columns: sub = sub[sub["exchange"].astype(str).str.upper() == "NSE"]
            col = "trading_symbol" if "trading_symbol" in sub.columns else sub.columns[0]
            idx = [str(x) for x in sub[col].tolist()]
            w(f"NSE index instruments: {len(idx)}")
            w("names: " + " | ".join(idx[:200]))
        else:
            w("no instrument_type column")
    except Exception as e:
        w("get_all_instruments FAILED: " + type(e).__name__ + " " + str(e)[:160])
    # 2. last price for indices (batches of 50)
    good, bad = [], []
    test = idx[:150] if idx else ["NIFTY", "BANKNIFTY", "SENSEX", "NIFTYIT", "NIFTYAUTO", "NIFTYPHARMA", "NIFTYMIDCAP150", "NIFTYSMALLCAP250", "NIFTY500"]
    for i in range(0, len(test), 50):
        part = test[i:i + 50]
        try:
            r = g.get_ltp(segment=g.SEGMENT_CASH, exchange_trading_symbols=tuple("NSE_" + s for s in part))
            for s in part:
                (good if r.get("NSE_" + s) is not None else bad).append(s)
        except Exception as e:
            w(f"get_ltp batch failed: {type(e).__name__} {str(e)[:140]}"); bad += part
        time.sleep(0.2)
    w(f"index last-price OK: {len(good)} of {len(test)}")
    w("OK: " + " | ".join(good))
    w("NO PRICE: " + " | ".join(bad[:80]))
    # 3. 5-minute candles
    now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=5, minutes=30)))
    st = (now - datetime.timedelta(days=4)).strftime("%Y-%m-%d 09:15:00"); en = now.strftime("%Y-%m-%d %H:%M:%S")
    for name, seg in (("NIFTY", g.SEGMENT_CASH), ("RELIANCE", g.SEGMENT_CASH)):
        try:
            r = g.get_historical_candle_data(trading_symbol=name, exchange=g.EXCHANGE_NSE, segment=seg, start_time=st, end_time=en, interval_in_minutes=5)
            c = r.get("candles") if isinstance(r, dict) else r
            w(f"candles {name}: {len(c or [])} bars; first={str((c or [None])[0])[:70]}; last={str((c or [None])[-1])[:70]}")
        except Exception as e:
            w(f"candles {name} FAILED: {type(e).__name__} {str(e)[:200]}")
    # newer candle call name, in case the one above does not exist in this SDK version
    try:
        if hasattr(g, "get_historical_candles"):
            r = g.get_historical_candles("NSE", "CASH", "NSE-NIFTY", st, en, "5minute")
            c = r.get("candles") if isinstance(r, dict) else r
            w(f"get_historical_candles NSE-NIFTY: {len(c or [])} bars")
        else:
            w("get_historical_candles not in this SDK")
    except Exception as e:
        w(f"get_historical_candles FAILED: {type(e).__name__} {str(e)[:160]}")

if __name__ == "__main__":
    try: main()
    except Exception: w("unexpected error: " + traceback.format_exc()[-400:])
    finish()
