"""Applies the price repair to the price files already saved, without downloading anything."""
import glob
import os

import pandas as pd

from price_repair import repair

n = 0
for f in sorted(glob.glob("data/prices/*.csv")):
    sym = os.path.basename(f)[:-4]
    try:
        d = pd.read_csv(f, parse_dates=["Date"]).set_index("Date")
    except Exception:
        continue
    d2 = repair(sym, d)
    if len(d2) != len(d) or not d2.equals(d):
        d2.index.name = "Date"
        d2.to_csv(f)
        n += 1
print(f"files changed: {n}")
