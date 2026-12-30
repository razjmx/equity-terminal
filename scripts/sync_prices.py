"""Copy the latest close from data/prices/SYM.csv into data/fundamentals/SYM.json (info block)
so metrics and DCF use today's price. Scales marketCap by the price ratio. Writes data/price_sync.txt.

Splits and bonus issues: the price history is restated after one, but the saved price, share count and book value are not.
So the saved price is compared with the history's close for the SAME day it was saved:
  same            -> no split since then; the move is real, however large
  2x, 5x, ...     -> a split or bonus happened; share count x factor, book value and 52-week range / factor, then sync
  anything else   -> left alone and listed in data/price_sync.txt
The factor is checked against NSE's record (data/corp_actions.json). That record can be weeks old, so a plain ratio
such as 2 or 5 is also accepted, and marked "not in NSE record yet"."""
import bisect, csv, json, os, glob, datetime, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ttm_eps

FUND = "data/fundamentals"
PRICES = "data/prices"
KEYS = ("currentPrice", "regularMarketPrice", "previousClose")
PLAIN = (1.2, 1.25, 4 / 3, 1.5, 2, 3, 4, 5, 6, 10, 20)   # ratios accepted without an NSE record
MAX_DAY = 0.40                         # a bigger one-day move in the history is treated as bad data

try:
    with open("data/corp_actions.json") as _f:
        ACT = json.load(_f)
except Exception:
    ACT = {}


def closes(path):
    out = []
    with open(path, newline="") as f:
        for row in csv.DictReader(f):
            try:
                c = float(row["Close"])
            except Exception:
                continue
            if c > 0:
                out.append((row["Date"][:10], c))
    return out


def nse_factor(sym, after, upto):
    """Product of the splits and bonus issues with an ex-date after 'after' and up to 'upto' (1.0 if none)."""
    f = 1.0
    for a in (ACT.get(sym) or {}).get("a", []):
        if after < a.get("d", "") <= upto and (a.get("f") or 0) > 0:
            f *= float(a["f"])
    return f


def split_check(sym, old, saved_on, exact, hist):
    """-> (factor, note). factor 1.0 = no split since the price was saved, None = cannot tell (leave the stock alone).
    exact: the saved price was a close from this same history; otherwise it is Yahoo's price at download time (looser match)."""
    dates = [d for d, _ in hist]
    k = bisect.bisect_right(dates, saved_on) - 1
    if k < 0:
        return None, "no price history for the day the saved price was taken"
    if exact and k == len(hist) - 1 and saved_on == hist[k][0]:
        return 1.0, ""                          # second run on the same day: the price has simply moved since the first, it is not a split
    if exact and saved_on > hist[-1][0]:
        return 1.0, ""                          # the history ends before the day the price was saved: nothing to compare it with, so no split can be read from it
    r = old / hist[k][1]
    tol = 0.02 if exact else 0.12
    tol = max(tol, 0.011 / hist[k][1])          # penny stocks: closes are rounded to 0.01
    rec = nse_factor(sym, hist[k][0], hist[-1][0])
    if abs(rec - 1) > 1e-6 and abs(r / rec - 1) <= tol:
        return rec, f"split or bonus x{rec:g} applied (NSE record)"
    if abs(r - 1) <= tol:
        if abs(rec - 1) > 1e-6 and abs(rec - 1) > 2 * tol:
            return None, f"NSE shows a split or bonus x{rec:g} but the price history is not restated for it"
        for i in range(k + 1, len(hist)):
            m = hist[i][1] / hist[i - 1][1] - 1
            if abs(m) > MAX_DAY and abs(hist[i][1] - hist[i - 1][1]) > 0.011:
                return None, f"one-day move of {m:+.0%} on {hist[i][0]}"
        return 1.0, ""
    if exact:
        for f in PLAIN:
            if abs(r / f - 1) <= max(0.005, 0.011 / hist[k][1]):
                return float(f), f"split or bonus x{f:g} applied (from the price history; not in NSE record yet)"
    return None, f"saved price {old} does not match the history's {hist[k][1]} for {hist[k][0]}"


def late_share_count(sym, info):
    """Yahoo can go on giving the old share count for months after a split or bonus, which leaves the market cap too low (LICI after its 1:1 bonus of May 2026).
    -> the factor to correct by, when an action of the last 400 days on NSE's record equals (within 5%) the share count in the filings over Yahoo's, and
    price / EPS agrees with Yahoo's own P/E, so the EPS side is known to be right. Otherwise None."""
    sh, px, pe = info.get("sharesOutstanding"), info.get("currentPrice"), info.get("trailingPE")
    try: t = ttm_eps.ttm(sym)
    except Exception: t = None
    if not t or not sh or not px or not pe or not t["own"] or t["eps"] <= 0 or t["own"] <= 0 or not 0.7 < px / t["eps"] / pe < 1.43: return None
    r = t["own"] / t["eps"] * 1e5 / sh; since = (datetime.date.today() - datetime.timedelta(days=400)).isoformat(); f = 1.0
    for a in (ACT.get(sym) or {}).get("a", []):
        if a.get("d", "") >= since and (a.get("f") or 0) > 0: f *= float(a["f"])
    return f if abs(f - 1) > 0.15 and abs(r / f - 1) <= 0.05 else None


FACES = (1, 2, 4, 5, 8, 10)


def share_count(sym, info):
    """Share counts that Yahoo has wrong, checked against the balance sheets (data/statements). -> (right count, note) or None.
    1. shares held by the company's own employee or merger trust are left out (Tech Mahindra, Eternal, M&M). The exchange counts them in the market cap.
    2. market cap on another count than the one Yahoo itself gives (India Cements): the one that equals paid-up capital / face value is right.
    3. new shares since the last count: from the balance sheet, or from data/capital_raises.csv until Yahoo has them."""
    try: S = json.load(open(f"data/statements/{sym}.json"))
    except Exception: return None
    mc, px, so = info.get("marketCap"), info.get("currentPrice"), info.get("sharesOutstanding")
    if not mc or not px or not so: return None
    def last(k):
        t = S.get(k) or {}; D = t.get("dates") or []
        if not D: return None
        R = {r[0]: r[1] for r in t.get("rows", [])}; g = lambda n: (R.get(n) or [None])[-1]
        f = 1.0
        for a in (ACT.get(sym) or {}).get("a", []):
            if a.get("d", "") > D[-1] and (a.get("f") or 0) > 0: f *= float(a["f"])
        return {"d": D[-1], "f": f, "iss": g("Share Issued"), "ord": g("Ordinary Shares Number"), "tr": g("Treasury Shares Number"), "cap": g("Capital Stock")}
    a, q = last("annual_balance"), last("quarterly_balance"); n = mc / px; note = []
    held = info.get("trust_shares") or 0
    fits = lambda cap, sh: any(abs(cap / sh / v - 1) < .01 for v in FACES)
    new = q if q and q["cap"] and (not a or q["d"] >= a["d"]) else a
    if not held and new and new["cap"] and abs(n / so - 1) > .15 and fits(new["cap"] * new["f"], so) and not fits(new["cap"] * new["f"], n):
        n = so; note.append("market cap was on another share count")
    if not held and a and q and a["ord"] and q["ord"] and a["cap"] and q["cap"] and q["d"] > a["d"]:
        up = q["ord"] / a["ord"]
        if up > 1.015 and abs(q["cap"] / a["cap"] / up - 1) < .01 and abs(n / (a["ord"] * a["f"]) - 1) < .01: n = q["ord"] * q["f"]; note.append(f"new shares in the balance sheet of {q['d']}")
    for r in ttm_eps.raise_rows(sym):
        w = float(r.get("shares_after_cr") or 0) * CR
        d = r["date"].strip()
        if w and new and d > new["d"]:
            for x in (ACT.get(sym) or {}).get("a", []):
                if x.get("d", "") > d and (x.get("f") or 0) > 0: w *= float(x["f"])
            if .1 < (n - held) / w < .985: n = w + held; note.append(f"new shares of {d}")
    if not held and a and a["tr"] and a["iss"] and a["ord"] and abs((a["ord"] + a["tr"]) / a["iss"] - 1) < .003:
        t = q["tr"] * q["f"] if q and q["tr"] else a["tr"] * a["f"]
        if .003 < t / n < .15 and so < a["iss"] * a["f"] * .997 or .003 < t / n < .15 and q and q["ord"] and abs(so / (q["ord"] * q["f"]) - 1) < .003 and abs(q["ord"] / a["iss"] - 1) > .003:
            n += t; info["trust_shares"] = round(t); note.append(f"{t / CR:.2f} crore shares held by the company's trust added")
    return (n, "; ".join(note)) if note else None


CR = 1e7


def main():
    updated = skipped = errors = 0
    notes = []
    tcs = None
    for fp in sorted(glob.glob(os.path.join(FUND, "*.json"))):
        sym = os.path.basename(fp)[:-5]
        pp = os.path.join(PRICES, sym + ".csv")
        if not os.path.exists(pp):
            skipped += 1
            continue
        try:
            hist = closes(pp)
            if not hist:
                skipped += 1
                continue
            date, px = hist[-1]
            with open(fp) as f:
                d = json.load(f)
            info = d.get("info")
            if not isinstance(info, dict):
                skipped += 1
                continue
            old = None
            for k in KEYS[:2]:
                v = info.get(k)
                if isinstance(v, (int, float)) and v > 0:
                    old = v
                    break
            before = json.dumps(info, sort_keys=True)
            if old:
                saved_on = info.get("price_synced_date")
                fac, why = split_check(sym, old, (saved_on or str(d.get("fetched_at") or ""))[:10], bool(saved_on), hist)
                if fac is None and abs(px / old - 1) <= MAX_DAY:
                    fac = 1.0                    # small move: sync as before
                    if saved_on and why.startswith("saved price"):
                        notes.append(f"{sym}: synced, but check the share count: {why}")
                elif fac is None:
                    notes.append(f"{sym}: price moved {px/old-1:+.0%} vs saved info ({old} -> {px}), not synced: {why}")
                    skipped += 1
                    continue
                if fac != 1.0:
                    notes.append(f"{sym}: {why}")
                    if isinstance(info.get("sharesOutstanding"), (int, float)):
                        info["sharesOutstanding"] = round(info["sharesOutstanding"] * fac)
                    if isinstance(info.get("trust_shares"), (int, float)): info["trust_shares"] = round(info["trust_shares"] * fac)
                    for k in ("bookValue", "fiftyTwoWeekHigh", "fiftyTwoWeekLow"):
                        if isinstance(info.get(k), (int, float)):
                            info[k] = round(info[k] / fac, 4)
                elif abs(px / old - 1) > MAX_DAY:
                    notes.append(f"{sym}: price moved {px/old-1:+.0%} ({old} -> {px}), synced: no split, no bad day in the history")
                if isinstance(info.get("marketCap"), (int, float)) and (old != px or fac != 1.0):
                    info["marketCap"] = info["marketCap"] * (fac * px / old)
            for k in KEYS:
                if k in info:
                    info[k] = px
            info["currentPrice"] = px
            info["price_synced_date"] = date
            g = late_share_count(sym, info)
            if g:
                info["sharesOutstanding"] = round(info["sharesOutstanding"] * g)
                if isinstance(info.get("marketCap"), (int, float)): info["marketCap"] *= g
                notes.append(f"{sym}: Yahoo's share count is from before a split or bonus; share count and market cap x{g:g}")
            sc = share_count(sym, info)
            if sc:
                info["sharesOutstanding"] = round(sc[0]); info["marketCap"] = sc[0] * info["currentPrice"]
                notes.append(f"{sym}: share count {sc[0] / CR:,.2f} crore: {sc[1]}")
            if json.dumps(info, sort_keys=True) != before:
                with open(fp, "w") as f:
                    json.dump(d, f)
                updated += 1
            if sym == "TCS":
                tcs = (date, px)
        except Exception as e:
            errors += 1
            notes.append(f"{sym}: {type(e).__name__} {e}")
    now = datetime.datetime.now(datetime.timezone.utc)
    with open("data/price_sync.txt", "w") as f:
        f.write(f"Run (UTC): {now:%Y-%m-%d %H:%M}\n")
        f.write(f"Updated: {updated} | skipped: {skipped} | errors: {errors}\n")
        f.write(f"TCS synced to: {tcs}\n")
        for n in notes[:150]:
            f.write(n + "\n")
    print("price sync done", updated, skipped, errors)


if __name__ == "__main__":
    main()
