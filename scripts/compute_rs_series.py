"""Compact closing-price history for the Relative strength page's Custom window (any length, daily / weekly / monthly bars).

Writes data/rs_series.json:
  dates  : the last N sessions of the Nifty 500 (the master calendar)
  bench  : {KEY: [close, ...]}  for every benchmark that has a history file
  stocks : {SYMBOL: [close, ...]} for the top-750 universe, lined up to `dates`
           (a missing day carries the previous close forward; days before the first price are null)
Starts at RS_SERIES_START (default 2023-12-01); about 3 years of daily bars, enough for 123 weekly bars or 500 daily bars.
The page does the arithmetic in the browser, so any length can be tried without re-running a workflow."""
import csv, json, os, datetime

PRICES = "data/prices"
BENCHES = ["NIFTY500", "NIFTY50", "NIFTYMID150", "NIFTYSML250", "BANKNIFTY", "SENSEX"]
START = os.environ.get("RS_SERIES_START", "2023-12-01")   # fixed start, so each day only appends one value per stock (keeps the repo history small)


def load(path):
    d = {}
    with open(path, newline="", encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            try:
                c = float(r["Close"])
                if c > 0:
                    d[r["Date"][:10]] = c
            except Exception:
                pass
    return d


def find(key):
    for p in (f"{PRICES}/{key}.csv", f"data/{key}.csv"):
        if os.path.exists(p):
            return p
    return None


def align(series, dates):
    out, last = [], None
    first = min(series) if series else None
    for d in dates:
        if d in series:
            last = series[d]
        out.append(round(last, 2) if (last is not None and first is not None and d >= first) else None)
    return out


def main():
    p500 = find("NIFTY500")
    if not p500:
        open("data/rs_series_log.txt", "w").write("Nifty 500 history not found.\n"); raise SystemExit(1)
    master = load(p500)
    dates = [d for d in sorted(master) if d >= START]
    bench = {}
    for k in BENCHES:
        p = find(k)
        if p:
            bench[k] = align(load(p), dates)
    syms = [r["symbol"] for r in csv.DictReader(open("data/universe.csv", newline="", encoding="utf-8-sig"))]
    stocks, skipped = {}, []
    for s in syms:
        p = f"{PRICES}/{s}.csv"
        if not os.path.exists(p):
            skipped.append(s); continue
        a = align(load(p), dates)
        if sum(x is not None for x in a) < 70:
            skipped.append(s); continue
        stocks[s] = a
    out = {"asof": dates[-1], "dates": dates, "bench": bench, "stocks": stocks}
    J = lambda x: json.dumps(x, separators=(",", ":"))
    with open("data/rs_series.json", "w") as f:       # one line per stock, so a daily change is a small diff
        f.write('{"asof":%s,\n"dates":%s,\n"bench":%s,\n"stocks":{\n' % (J(out["asof"]), J(dates), J(bench)))
        f.write(",\n".join('%s:%s' % (J(k), J(v)) for k, v in stocks.items()))
        f.write("\n}}\n")
    size = os.path.getsize("data/rs_series.json") / 1e6
    msg = (f"Run (UTC): {datetime.datetime.now(datetime.timezone.utc):%Y-%m-%d %H:%M}\n"
           f"rs_series.json: {len(dates)} sessions from {dates[0]} to {dates[-1]}, {len(stocks)} stocks, {len(bench)} benchmarks, {size:.1f} MB; skipped {len(skipped)} {skipped[:10]}\n")
    open("data/rs_series_log.txt", "w").write(msg); print(msg)


if __name__ == "__main__":
    main()
