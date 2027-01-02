"""One-time job for an older year of the IPO Insights tab: collects what NSE and BSE have on every share that started trading in YEAR -> data/probe/ipo_<year>_raw.json.
Run by hand: Tools -> ipo-history (YEAR is 2025 unless set). Nothing on the website reads this file: the list is checked first and then saved as data/mkt/ipo_year_<year>.json.
issues: NSE's past public issues of that year. new: shares not traded before (half a year of earlier files is read to know the old ones), with the figures of their first day.
jumps: days on which a price fell by more than a fifth overnight (split, bonus or a real fall: looked at by hand). acts: splits and bonuses in NSE's corporate actions. last: newest close."""
import csv, datetime as dt, io, json, os, sys, time, zipfile

import fetch_ipo_year as F

Y = int(os.environ.get("YEAR") or os.environ.get("ONLY") or 2025); OUT = f"data/probe/ipo_{Y}_raw.json"
TODAY = F.IST.date(); T0 = time.time(); BUDGET = float(os.environ.get("BUDGET_MIN", "150")) * 60


def day_file(S, ex, d):
    u, ref = F.URL[ex]
    for i in range(3):
        try:
            r = S.get(u.format(f"{d:%Y%m%d}"), headers={**F.UA, "Referer": ref}, timeout=45)
            if r.status_code == 404: return []
            if r.status_code == 200:
                b = r.content
                if b[:2] == b"PK": z = zipfile.ZipFile(io.BytesIO(b)); b = z.read(z.namelist()[0])
                t = b.decode("utf-8", "replace")
                if "ISIN" not in t[:600]: return []
                out = []
                for x in csv.DictReader(io.StringIO(t)):
                    x = {(k or "").strip(): (v or "").strip() for k, v in x.items() if isinstance(v, str)}
                    o, c = F.num(x.get("OpnPric")), F.num(x.get("ClsPric"))
                    if x.get("FinInstrmTp") == "STK" and o and c: out.append((x["TckrSymb"], x["ISIN"], x.get("FinInstrmNm") or "", x.get("SctySrs") or "", o, c, F.num(x.get("PrvsClsgPric")), F.num(x.get("TtlTradgVol"))))
                return out
        except Exception as e: print(ex, d, type(e).__name__, flush=True)
        time.sleep(3 + 4 * i)
    return None


def api(S, url, ref="https://www.nseindia.com/all-upcoming-issues-ipo"):
    for i in range(3):
        try:
            r = S.get(url, headers={**F.UA, "Referer": ref}, timeout=40)
            if r.status_code == 200: return r.json()
            print(url[-60:], r.status_code, flush=True)
            S.get("https://www.nseindia.com/", timeout=30)
        except Exception as e: print(url[-60:], type(e).__name__, flush=True)
        time.sleep(3)
    return None


def main():
    S = F.session(); S.get("https://www.nseindia.com/", timeout=30); res = {"year": Y, "log": []}
    L = api(S, "https://www.nseindia.com/api/public-past-issues") or []
    res["issues"] = [p for p in L if isinstance(p, dict) and str(Y) in str(p.get("listingDate") or "") and p.get("securityType") in ("Equity", "SME")]
    res["log"].append(f"NSE past issues: {len(L)} in all, {len(res['issues'])} shares listed in {Y}"); print(res["log"][-1], flush=True)
    res["detail"] = {}
    for p in res["issues"]:                 # size of the issue and subscription, where NSE still gives them
        s = p.get("symbol")
        j = api(S, f"https://www.nseindia.com/api/ipo-detail?symbol={s}&series={'SME' if p['securityType'] == 'SME' else 'EQ'}")
        res["detail"][s] = {"info": ((j.get("issueInfo") or {}).get("dataList") or [])[:40], "bid": (j.get("bidDetails") or [])[-12:]} if isinstance(j, dict) else None
        if len(res["detail"]) == 8 and not any(res["detail"].values()): res["log"].append("ipo-detail gives nothing for old issues"); break
        time.sleep(.5)
    acts = []
    for seg in ("equities", "sme"):
        a = dt.date(Y, 1, 1)
        while a <= TODAY:
            b = min(a + dt.timedelta(days=89), TODAY)
            j = api(S, f"https://www.nseindia.com/api/corporates-corporateActions?index={seg}&from_date={a:%d-%m-%Y}&to_date={b:%d-%m-%Y}", "https://www.nseindia.com/companies-listing/corporate-filings-actions") or []
            acts += [{"s": x.get("symbol"), "isin": x.get("isin"), "d": x.get("exDate"), "t": x.get("subject")} for x in j if isinstance(x, dict) and any(w in str(x.get("subject")).lower() for w in ("split", "bonus", "sub-division", "consolidation"))]
            a = b + dt.timedelta(days=1); time.sleep(1)
    res["acts"] = acts; res["log"].append(f"splits and bonuses: {len(acts)}"); print(res["log"][-1], flush=True)
    old = {"NSE": set(), "BSE": set()}; new = {"NSE": {}, "BSE": {}}; prev = {"NSE": {}, "BSE": {}}; n = miss = 0
    first = dt.date(Y, 1, 1); d = first - dt.timedelta(days=190)
    while d <= TODAY:
        if time.time() - T0 > BUDGET: res["log"].append(f"stopped at {d}: time is up"); break
        if d.weekday() > 4 or (d < first - dt.timedelta(days=45) and d.weekday() != 2): d += dt.timedelta(days=1); continue       # before that: Wednesdays only
        for ex in ("NSE", "BSE"):
            R = day_file(S, ex, d); time.sleep(.35); n += 1
            if R is None: miss += 1; res["log"].append(f"{ex} {d}: not read"); continue
            for s, isin, nm, ser, o, c, p, v in R:
                if d < first: old[ex] |= {s, isin}; continue
                N = new[ex]
                I = IDX[ex]
                if s not in old[ex] and isin not in old[ex]:
                    if d.year == Y: N[s] = {"s": s, "isin": isin, "n": nm, "ser": ser, "lt": d.isoformat(), "op": o, "cl": c, "pc": p, "v": v, "jumps": []}; I[s] = I[isin] = s
                k = I.get(s) or I.get(isin); old[ex] |= {s, isin}
                if not k: continue
                x = N[k]; I[s] = I[isin] = k; q = prev[ex].get(k)          # a split changes the ISIN, a new name the symbol
                if isin != x["isin"]: x["isin2"] = isin
                if s != k: x["s2"] = s
                if q and c / q < .8: x["jumps"].append([d.isoformat(), q, o, c, p])
                prev[ex][k] = c; x["last"] = [d.isoformat(), c]
        if d.day < 3: print(d, n, "files", {e: len(v) for e, v in new.items()}, flush=True)
        d += dt.timedelta(days=1)
    res["new"] = {ex: list(v.values()) for ex, v in new.items()}
    res["log"].append(f"{n} files asked, {miss} not read; new shares NSE {len(new['NSE'])}, BSE {len(new['BSE'])}; {(time.time() - T0) / 60:.0f} minutes"); print(res["log"][-1])
    os.makedirs("data/probe", exist_ok=True); json.dump(res, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    return 0 if len(res["issues"]) or len(new["BSE"]) else 1


IDX = {"NSE": {}, "BSE": {}}
if __name__ == "__main__": sys.exit(main())
