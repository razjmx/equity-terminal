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
    done = False
    for t in tickers:
        try:
            df = yf.Ticker(t).history(start="2010-01-01", interval="1d", auto_adjust=False)     # as far back as the Nifty 50 file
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
    if not done:
        log.append(f"{name}: NOT AVAILABLE (site will show a proxy from our own stocks if one exists)")
open("data/indices_fetch.txt", "w").write("\n".join(log) + "\n")
print("\n".join(log))
