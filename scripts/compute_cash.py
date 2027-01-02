"""Is profit turning into cash? For every company except banks, lenders and insurers, from the yearly statements (data/statements).
Writes data/cash.json {"gen", "s": {symbol: {"y": [years], "np": [net profit], "cfo": [cash from operations], "fcf": [free cash flow], "rd": [receivable days], "c3", "c1", "f3", "fl": [warnings]}}}, Rs crore
  c3  cash from operations as % of net profit, last 3 years together (needs all three years and a profit over them)
  c1  the same for the latest year;  f3  free cash flow (after capital spending) as % of net profit, 3 years
  warnings:  neg   cash from operations was negative in the latest year although the company made a profit
             low   less than half of 3 years' profit arrived as cash
             gap   latest year: profit up 10% or more, cash from operations down 10% or more
             rec   customers take longer to pay: receivable days up by a fifth or more and by at least 10 days in a year"""
import datetime as dt, glob, json, os
import pandas as pd

CR = 1e7
# groups with a large lending company inside their consolidated figures: new loans count as cash going out, so the warnings say nothing about them
LENDER_INSIDE = {"M&M", "LT", "GRASIM", "ASHOKLEY", "TVSMOTOR", "TVSHLTD", "BAJAJ-AUTO", "GODREJIND"}


def main():
    P = {x["s"]: x for x in json.load(open("data/peers.json"))["stocks"]}; uni = {}
    for f in ("data/universe_all.csv", "data/universe.csv"):
        if os.path.exists(f):
            d = pd.read_csv(f)
            if "industry" in d: uni.update({str(s): str(i) for s, i in zip(d["symbol"], d["industry"])})
    out, skip = {}, {"financial": 0, "no figures": 0, "old": 0}; oldest = (dt.date.today() - dt.timedelta(days=610)).isoformat()
    for f in sorted(glob.glob("data/statements/*.json")):
        s = os.path.basename(f)[:-5]; p = P.get(s, {})
        if p.get("type") in ("financial", "bank", "nbfc", "insurance") or "Financial" in (p.get("macro") or "") + (p.get("sec") or "") + uni.get(s, "") or os.path.exists(f"data/fin/{s}.json"): skip["financial"] += 1; continue
        try: j = json.load(open(f))
        except Exception: continue
        def row(sec, *names):
            t = j.get(sec) or {}; R = {k: v for k, v in t.get("rows") or []}
            for n in names:
                if n in R: return {d: v for d, v in zip(t["dates"], R[n]) if v is not None}
            return {}
        cfo, fcf = row("annual_cashflow", "Operating Cash Flow"), row("annual_cashflow", "Free Cash Flow")
        np_ = row("annual_income", "Net Income Including Noncontrolling Interests", "Net Income"); rev = row("annual_income", "Total Revenue"); rc = row("annual_balance", "Accounts Receivable")
        Y = sorted(set(cfo) & set(np_))[-5:]
        if len(Y) < 2: skip["no figures"] += 1; continue
        if Y[-1] < oldest: skip["old"] += 1; continue
        gap = [(dt.date.fromisoformat(b) - dt.date.fromisoformat(a)).days for a, b in zip(Y, Y[1:])]
        while gap and not all(330 <= g <= 400 for g in gap): Y = Y[1:]; gap = gap[1:]                     # only years that follow each other
        if len(Y) < 2: skip["no figures"] += 1; continue
        n, c = [np_[d] for d in Y], [cfo[d] for d in Y]; rd = [round(rc[d] / rev[d] * 365) if d in rc and rev.get(d, 0) > 0 and 0 <= rc[d] / rev[d] < 10 else None for d in Y]; fr = [fcf.get(d) for d in Y]
        pct = lambda a, b: round(sum(a) / sum(b) * 100) if sum(b) > 0 else None; r = {"y": [d[:7] for d in Y], "np": [round(x / CR, 1) for x in n], "cfo": [round(x / CR, 1) for x in c], "fcf": [None if x is None else round(x / CR, 1) for x in fr], "rd": rd}
        r["c1"] = pct(c[-1:], n[-1:]); r["c3"] = pct(c[-3:], n[-3:]) if len(Y) >= 3 else None; r["f3"] = pct(fr[-3:], n[-3:]) if len(Y) >= 3 and all(x is not None for x in fr[-3:]) else None; w = []
        if n[-1] > 0 and c[-1] < 0: w.append("neg")
        if r["c3"] is not None and r["c3"] < 50: w.append("low")
        if n[-2] > 0 and c[-2] > 0 and n[-1] >= 1.1 * n[-2] and c[-1] <= 0.9 * c[-2]: w.append("gap")
        if rd[-1] is not None and rd[-2] and rd[-1] >= 1.2 * rd[-2] and rd[-1] - rd[-2] >= 10: w.append("rec")
        if s in LENDER_INSIDE: w = []; r["ln"] = 1
        r["fl"] = w; out[s] = r
    json.dump({"gen": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M"), "s": out}, open("data/cash.json", "w"), separators=(",", ":"))
    k = lambda f: sum(f in r["fl"] for r in out.values())
    print(f"cash: {len(out)} companies, left out {skip}; warnings neg {k('neg')} low {k('low')} gap {k('gap')} rec {k('rec')}; 3-year figure for {sum(r['c3'] is not None for r in out.values())}")


if __name__ == "__main__": main()
