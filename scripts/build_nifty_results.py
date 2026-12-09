"""Step 2: turns data/nsefin_raw/SYMBOL.json (NSE's raw results feed) into data/nsefin/SYMBOL.json for the site.
Per stock: the latest 8 quarters in date order, consolidated where the company files it, otherwise standalone. Amounts are in Rs lakh, EPS in Rs."""
import json, os, glob, datetime as dt

RAW, OUT = "data/nsefin_raw", "data/nsefin"
os.makedirs(OUT, exist_ok=True)


def num(v):
    try: return float(str(v).replace(",", ""))
    except Exception: return None


def qdate(s):
    try: return dt.datetime.strptime(s.strip(), "%d %b %Y").strftime("%Y-%m-%d")
    except Exception: return None


def filed(s):
    try: return dt.datetime.strptime(s.strip(), "%d-%b-%Y %H:%M").isoformat()
    except Exception: return ""


def main():
    n = 0
    for f in sorted(glob.glob(f"{RAW}/*.json")):
        try: rows = json.load(open(f))
        except Exception: continue
        if not isinstance(rows, list) or not rows: continue
        by = {"C": {}, "S": {}}
        for r in rows:
            d = qdate(r.get("gfrQuaterEnded") or "")
            if not d: continue
            k = "C" if str(r.get("gfrConsolidated", "")).lower().startswith("cons") else "S"
            q = {"d": d, "inc": num(r.get("gfrTotalIncome")), "pbt": num(r.get("gfrProBefTax")), "pat": num(r.get("gfrNetProLoss")),
                 "eps": num(r.get("gfrErnPerShare")), "aud": r.get("gfrAuditedUnaudited"), "at": filed(r.get("gfSystym") or "")}
            old = by[k].get(d)
            if not old or q["at"] >= old["at"]: by[k][d] = q   # a later filing for the same quarter replaces the earlier one
        k = "C" if by["C"] else "S"
        qs = sorted(by[k].values(), key=lambda x: x["d"])[-8:]   # latest 8 quarters (2 years), as many as the company has filed
        for q in qs: q.pop("at", None)
        sym = rows[0].get("gfrsymbol") or os.path.basename(f)[:-5]
        json.dump({"symbol": sym, "basis": "consolidated" if k == "C" else "standalone", "unit": "lakh", "q": qs,
                   "standalone": sorted(({kk: v for kk, v in x.items() if kk != "at"} for x in by["S"].values()), key=lambda x: x["d"])[-8:] if k == "C" else []},
                  open(f"{OUT}/{os.path.basename(f)}", "w"), ensure_ascii=False, separators=(",", ":"))
        n += 1
    print(f"Nifty results: {n} stocks built")


if __name__ == "__main__":
    main()
