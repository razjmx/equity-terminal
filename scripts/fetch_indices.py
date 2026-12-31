"""Download extra index histories from Yahoo Finance into data/prices/<NAME>.csv.
Tries several Yahoo tickers per index and keeps the first that returns data.
Writes data/indices_fetch.txt saying which ticker worked. Nothing is overwritten if all fail."""
import os, datetime
import yfinance as yf

OUT = "data/prices"
WANT = {
    "SENSEX": ["^BSESN"],
    "BANKNIFTY": ["^NSEBANK"],
    "NIFTYMID150": ["NIFTYMIDCAP150.NS", "^NIFTYMIDCAP150", "NIFTY_MIDCAP_150.NS"],
    "NIFTYSML250": ["NIFTYSMLCAP250.NS", "^NIFTYSMLCAP250", "NIFTY_SMLCAP_250.NS"],
}
os.makedirs(OUT, exist_ok=True)
log = [f"Run (UTC): {datetime.datetime.utcnow():%Y-%m-%d %H:%M}"]
for name, tickers in WANT.items():
    done = False; tk = None
    for t in tickers:
        try:
            tk = yf.Ticker(t); df = tk.history(start="2010-01-01", interval="1d", auto_adjust=False)     # as far back as the Nifty 50 file
            df = df.dropna(subset=["Close"])
            if len(df) < 200:
                log.append(f"{name}: {t} too few rows ({len(df)})")
                continue
            try: had = sum(1 for _ in open(f"{OUT}/{name}.csv")) - 1
            except OSError: had = 0
            if len(df) < 0.8 * had:
                log.append(f"{name}: {t} sent {len(df)} rows, the saved file has {had}: kept the saved file")
                done = True
                break
            df.index = df.index.tz_localize(None) if df.index.tz is not None else df.index
            df.index.name = "Date"
            df[["Open", "High", "Low", "Close", "Volume"]].round(2).to_csv(f"{OUT}/{name}.csv")
            log.append(f"{name}: OK via {t}, {len(df)} rows, last {df.index[-1]:%Y-%m-%d} close {df['Close'].iloc[-1]:.2f}")
            done = True
            break
        except Exception as e:
            log.append(f"{name}: {t} failed {e!r}")
    try:                                                      # the latest day from NSE when Yahoo has not sent it yet
        import pandas as pd, nse_fill
        d, new = nse_fill.fill(name, pd.read_csv(f"{OUT}/{name}.csv", parse_dates=["Date"]).set_index("Date"), log.append)
        if new: d.round(2).to_csv(f"{OUT}/{name}.csv"); log.append(f"{name}: {', '.join(new)} added from NSE")
    except Exception as e: log.append(f"{name}: NSE fill failed {e!r}"[:160])
    try:                                                      # still a day short (Sensex: NSE's files do not have it): the closing level that Yahoo shows on its quote page
        import pandas as pd
        m = tk.history_metadata or {}; q = m.get("regularMarketTime"); c = m.get("regularMarketPrice")
        q = pd.Timestamp(q, unit="s", tz="UTC") if isinstance(q, (int, float)) else pd.Timestamp(q)
        q = (q.tz_localize("UTC") if q.tz is None else q).tz_convert("Asia/Kolkata"); now = pd.Timestamp.now(tz="Asia/Kolkata")
        d = pd.read_csv(f"{OUT}/{name}.csv", parse_dates=["Date"]).set_index("Date"); day = q.tz_localize(None).normalize()
        over = now.normalize() > q.normalize() or now.hour >= 16                     # only after the session has ended
        if c and over and q.hour >= 15 and day > d.index[-1] and day.weekday() < 5 and abs(c / d["Close"].iloc[-1] - 1) < .15:
            d.loc[day] = [d["Close"].iloc[-1], m.get("regularMarketDayHigh") or c, m.get("regularMarketDayLow") or c, c, 0]; d["Volume"] = d["Volume"].astype("int64")
            d.round(2).to_csv(f"{OUT}/{name}.csv"); log.append(f"{name}: {day:%Y-%m-%d} close {c} added from Yahoo's quote")
    except Exception as e: log.append(f"{name}: quote not used {e!r}"[:160])
    if not done:
        log.append(f"{name}: NOT AVAILABLE (site will show a proxy from our own stocks if one exists)")
open("data/indices_fetch.txt", "w").write("\n".join(log) + "\n")
print("\n".join(log))
