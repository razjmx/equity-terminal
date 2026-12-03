"""Probe only: can we read the missing mutual fund fields (managers, holdings, asset allocation, exit load, riskometer, benchmark) from Groww's public pages?
Fetches ONE fund page and logs which fields exist. Saves nothing else. Writes data/groww_probe_log.txt."""
import re, json, requests, datetime as dt
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "Accept": "text/html,application/json,*/*", "Accept-Language": "en-IN,en;q=0.9"}
LOG = [f"{dt.datetime.utcnow():%Y-%m-%d %H:%M} UTC"]
WANT = ["fund_manager", "fund_manager_details", "holdings", "stock_holdings", "asset_allocation", "exit_load", "riskometer", "risk", "benchmark", "min_investment_amount", "min_sip_investment", "expense_ratio", "aum", "launch_date", "category", "sub_category", "scheme_code", "isin", "return_stats", "stamp_duty", "lock_in", "nav", "rating", "sector", "pe", "pb", "turnover"]

def walk(o, path="", out=None):
    out = {} if out is None else out
    if isinstance(o, dict):
        for k, v in o.items():
            p = f"{path}.{k}" if path else k
            out[p] = v; walk(v, p, out)
    elif isinstance(o, list):
        for i, v in enumerate(o[:3]): walk(v, f"{path}[{i}]", out)
    return out

def trial(label, url, **kw):
    try:
        r = requests.get(url, headers=UA, timeout=40, **kw)
        LOG.append(f"{label}: HTTP {r.status_code}, {len(r.text)} bytes, type {r.headers.get('content-type','')[:40]}")
        return r
    except Exception as e:
        LOG.append(f"{label}: {e!r}"[:200]); return None

# 1. search endpoint (to see whether schemes can be found by name)
r = trial("search", "https://groww.in/v1/api/search/v1/entity", params={"app": "false", "page": 0, "q": "hdfc defence fund direct", "size": 5})
if r is not None and r.status_code == 200:
    try:
        for x in (r.json().get("content") or [])[:5]: LOG.append(f"  hit: {json.dumps(x)[:200]}")
    except Exception as e: LOG.append(f"  not json: {e!r}")

# 2. one public fund page; Groww pages embed their data as JSON in __NEXT_DATA__
r = trial("fund page", "https://groww.in/mutual-funds/hdfc-defence-fund-direct-growth")
if r is not None and r.status_code == 200:
    m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', r.text, re.S)
    LOG.append(f"__NEXT_DATA__ present: {bool(m)}")
    if m:
        try:
            J = json.loads(m.group(1)); flat = walk(J)
            LOG.append(f"json keys found: {len(flat)}")
            for w in WANT:
                hits = [p for p in flat if p.split('.')[-1].lower().split('[')[0] == w]
                LOG.append(f"  {w}: {'YES ' + hits[0][-70:] + ' = ' + json.dumps(flat[hits[0]])[:120] if hits else 'no'}")
            fm = [p for p in flat if 'manager' in p.lower()][:6]; LOG.append(f"manager-like paths: {fm}")
            ho = [p for p in flat if 'holding' in p.lower()][:6]; LOG.append(f"holding-like paths: {ho}")
        except Exception as e: LOG.append(f"parse error: {e!r}")
    else:
        LOG.append("first 300 chars: " + r.text[:300].replace("\n", " "))

# 3. does Groww's official trading API cover mutual funds? (needs a paid account token, so only the open docs page is checked)
trial("trading api docs", "https://groww.in/trade-api/docs/curl")
open("data/groww_probe_log.txt", "w").write("\n".join(LOG) + "\n")
print("\n".join(LOG))
