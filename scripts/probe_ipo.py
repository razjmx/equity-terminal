"""Probe: which detailed IPO fields do public exchange feeds give? Writes data/probe/ipo_probe_log.txt (summary)
and data/probe/ipo_*.json (raw responses, trimmed). Nothing here is used by the site; it only tells us what exists."""
import json, os, re, time
try:
    from curl_cffi import requests as _cr
    requests = _cr
    _IMP = {"impersonate": "chrome124"}
except Exception:
    import requests
    _IMP = {}

OUT = "data/probe"; os.makedirs(OUT, exist_ok=True)
H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
     "Accept": "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9", "Referer": "https://www.nseindia.com/"}
S = requests.Session(**_IMP); S.headers.update(H)
LOG = []


def log(*a):
    s = " ".join(str(x) for x in a); print(s, flush=True); LOG.append(s)


def warm(urls=("https://www.nseindia.com/", "https://www.nseindia.com/market-data/live-equity-market")):
    for u in urls:
        try: S.get(u, timeout=25)
        except Exception: pass
        time.sleep(1.2)


def keys(o, d=0, maxd=3):
    """compact outline of a JSON object: keys, list lengths, first values"""
    if d > maxd: return "…"
    if isinstance(o, dict):
        return {k: keys(v, d + 1, maxd) for k, v in list(o.items())[:60]}
    if isinstance(o, list):
        return [f"list[{len(o)}]", keys(o[0], d + 1, maxd)] if o else []
    s = str(o)
    return s[:60]


def probe(tag, url, ref=None, host="nse"):
    hd = dict(H)
    if ref: hd["Referer"] = ref
    if host == "bse": hd.update({"Origin": "https://www.bseindia.com", "Referer": "https://www.bseindia.com/"})
    r = None
    for i in range(3):
        try:
            r = S.get(url, headers=hd, timeout=40)
            if r.status_code == 200: break
        except Exception as e:
            log(f"[{tag}] ERROR {type(e).__name__}: {str(e)[:120]}  {url}"); r = None
        time.sleep(2 + 2 * i)
        if i == 1 and host == "nse": warm()
    if r is None: return None
    ct = r.headers.get("content-type", "")
    log(f"[{tag}] {r.status_code} {ct[:40]} {len(r.content)} bytes  {url}")
    if r.status_code != 200: return None
    try:
        j = r.json()
    except Exception:
        log(f"   not JSON; starts: {r.text[:160]!r}"); return None
    json.dump(j, open(f"{OUT}/ipo_{tag}.json", "w"), ensure_ascii=False)
    if os.path.getsize(f"{OUT}/ipo_{tag}.json") > 400000:
        json.dump(str(j)[:400000], open(f"{OUT}/ipo_{tag}.json", "w"))
    log("   outline:", json.dumps(keys(j), ensure_ascii=False)[:1800])
    return j


def pick():
    d = json.load(open("data/mkt/ipo.json"))
    out = []
    for r in (d.get("current") or []):
        out.append(("open_" + ("sme" if "SME" in (r.get("series") or "") + (r.get("segment") or "") else "eq"), r.get("symbol"), "SME" if "SME" in (r.get("series") or "") + (r.get("segment") or "") else "EQ"))
    for r in (d.get("upcoming") or [])[:2]:
        out.append(("up", r.get("symbol"), "SME" if "SME" in (r.get("series") or "") else "EQ"))
    for r in (d.get("past") or []):
        if r.get("securityType") in ("Equity", "SME") and not re.match(r"\d", r.get("symbol") or ""):
            out.append(("past_" + r["securityType"].lower(), r.get("symbol"), "SME" if r["securityType"] == "SME" else "EQ"))
    seen, res = set(), []
    for t, s, ser in out:
        if t in seen or not s: continue
        seen.add(t); res.append((t, s, ser))
    return res[:7]


def main():
    warm()
    tg = pick(); log("targets:", tg)
    log("\n=== CONTROL: feeds we already use ===")
    probe("control_current", "https://www.nseindia.com/api/ipo-current-issue")
    probe("control_upcoming", "https://www.nseindia.com/api/all-upcoming-issues?category=ipo")
    for tag, sym, ser in tg:
        log(f"\n=== {tag} {sym} ({ser}) ===")
        base = "https://www.nseindia.com/api/"
        ref = f"https://www.nseindia.com/market-data/issue-information?symbol={sym}&series={ser}&type=Active"
        for name, path in [
            ("detail", f"ipo-detail?symbol={sym}&series={ser}"),
            ("detail2", f"ipo-detail?symbol={sym}"),
            ("bid", f"ipo-bid-details?symbol={sym}&series={ser}"),
            ("cat", f"ipo-active-category?symbol={sym}"),
            ("cat2", f"ipo-active-category?symbol={sym}&series={ser}"),
            ("issueinfo", f"issue-information?symbol={sym}&series={ser}"),
            ("daily", f"ipo-daily-bidding?symbol={sym}&series={ser}"),
            ("anchor", f"ipo-anchor-details?symbol={sym}&series={ser}"),
        ]:
            probe(f"{tag}_{name}", base + path, ref)
            time.sleep(1)
    # exchange issue-information via BSE (different host, needs its own Referer)
    log("\n=== BSE ===")
    bh = "https://www.bseindia.com/"
    for name, u in [
        ("bse_ipo_list", "https://api.bseindia.com/BseIndiaAPI/api/GetIPOData/w?Type=1&scripcode=&issuetype=&status=Active"),
        ("bse_ipo_list2", "https://api.bseindia.com/BseIndiaAPI/api/IPOIssuesByStatus/w?status=Active"),
        ("bse_ipo_cat", "https://api.bseindia.com/BseIndiaAPI/api/IPOCategorywiseDataBySCode/w?scripcode=&type=1"),
    ]:
        probe(name, u, bh, host="bse"); time.sleep(1)
    open(f"{OUT}/ipo_probe_log.txt", "w").write("\n".join(LOG))


if __name__ == "__main__":
    main()
