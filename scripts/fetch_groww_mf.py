"""Fund managers, holdings, exit load, benchmark, riskometer label and other factsheet items for the biggest direct-plan funds.
Source: the public Groww fund page (JSON embedded in the page). Unofficial and can change, so this is a stopgap until a licensed feed.
Writes one small file per fund: data/mf/g/<AMFI code>.json, and data/mf/g_log.txt. Slow on purpose (one page every ~1.5 s). Resumable: a fund
fetched in the last 6 days is skipped (by the date saved inside its file). N (how many funds) comes from the environment, default 500."""
import os, re, json, time, random, requests, datetime as dt
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "Accept": "text/html,application/json,*/*", "Accept-Language": "en-IN,en;q=0.9"}
N = int(os.environ.get("N") or 500)
NOW = dt.datetime.utcnow()
LOG = [f"{NOW:%Y-%m-%d %H:%M} UTC, target {N} funds"]
OUT = "data/mf/g"; os.makedirs(OUT, exist_ok=True)
S = requests.Session(); S.headers.update(UA)

IX = json.load(open("data/mf/index.json"))
try: AUM = json.load(open("data/mf/extra.json")).get("aumc", {})
except Exception: AUM = {}
rows = [r for r in IX["rows"] if r.get("p") == "D" and not r.get("x") and not re.search(r"\bETF\b|exchange traded", r["n"], re.I)]
rows.sort(key=lambda r: -(AUM.get(r["c"]) or 0) if AUM.get(r["c"]) else 1e12 - (r.get("y3") or 0))
rows = rows[:N]

def slug(n):
    n = re.sub(r"\s*-\s*(direct|regular).*$", "", n, flags=re.I)
    n = re.sub(r"\b(growth|option|plan)\b", "", n, flags=re.I)
    return re.sub(r"[^a-z0-9]+", "-", n.lower()).strip("-") + "-direct-growth"

def fetch(url):
    for wait in (0, 10, 40):
        time.sleep(wait)
        try:
            r = S.get(url, timeout=40)
            if r.status_code == 200: return r
            if r.status_code == 404: return None
            if r.status_code not in (429, 500, 502, 503, 504): return None
        except Exception: pass
    return False

def page_data(r):
    m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', r.text, re.S)
    if not m: return None
    try: return json.loads(m.group(1))["props"]["pageProps"]["mfServerSideData"]
    except Exception: return None

def find_slugs(name, code, isin=None):
    """Candidate fund-page slugs from Groww's search: hits that carry our AMFI code first, then the other scheme hits."""
    first, rest = [], []
    core = re.sub(r"\s*-\s*(direct|regular).*$", "", name, flags=re.I)
    for q in (([isin] if isin else []) + [core + " direct growth", core, re.sub(r"\b(fund|plan|scheme)\b", "", core, flags=re.I).strip()]):
        time.sleep(0.8)
        try:
            j = S.get("https://groww.in/v1/api/search/v1/entity", params={"app": "false", "page": 0, "q": q, "size": 8}, timeout=30).json()
        except Exception: continue
        for x in j.get("content") or []:
            if x.get("entity_type") != "Scheme": continue
            sl = [v for v in x.values() if isinstance(v, str) and re.fullmatch(r"[a-z0-9-]+-direct-(plan-)?growth", v)]
            if not sl: continue
            (first if any(str(v) == code for v in x.values()) else rest).append(sl[0])
        if first: break
    out = []
    for v in first + rest:
        if v not in out: out.append(v)
    return out[:3]

def scalar(d):
    return {k: v for k, v in d.items() if isinstance(v, (str, int, float, bool)) and (not isinstance(v, str) or len(v) < 600)}

def build(m):
    o = {"at": f"{NOW:%Y-%m-%d}", "m": scalar(m)}
    fm = m.get("fund_manager_details") or []
    o["mgr"] = [{k: v for k, v in x.items() if k not in ("scheme_code", "plan_id", "person_id") and v is not None} for x in fm][:6]
    o["hold"] = [{k: v for k, v in h.items() if k != "scheme_code" and v is not None} for h in (m.get("holdings") or [])][:700]
    for h in o["hold"][80:]:                                   # small holdings: only what the overlap page needs
        for k in ("portfolio_date", "market_value"): h.pop(k, None)
    for k in ("benchmark", "exit_load", "min_investment_amount", "min_sip_investment", "min_additional_investment", "stamp_duty", "lock_in", "expense_ratio", "aum", "launch_date", "category", "sub_category", "fund_house", "scheme_name", "description", "investment_objective"):
        if k in m and m[k] not in (None, ""): o.setdefault("m", {})[k] = m[k]
    rs = m.get("return_stats") or []
    if rs and isinstance(rs[0], dict):
        o["rs"] = {k: v for k, v in rs[0].items() if isinstance(v, (str, int, float)) and k != "scheme_code"}
    return o

def fresh(f):
    """Judged by the date inside the file. The file's own time cannot be used: every GitHub run downloads the repo again, so every file looks new."""
    try: return (NOW - dt.datetime.strptime(json.load(open(f))["at"], "%Y-%m-%d")).days < 6
    except Exception: return False

ok = skip = miss = fail = 0; streak = 0; sample = True
for i, r in enumerate(rows):
    f = f"{OUT}/{r['c']}.json"
    if fresh(f): skip += 1; continue
    time.sleep(1.2 + random.random() * 0.8)
    resp = fetch("https://groww.in/mutual-funds/" + slug(r["n"]))
    m = page_data(resp) if resp else None
    if (not m or str(m.get("scheme_code")) != r["c"]) and resp is not False:
        for s2 in find_slugs(r["n"], r["c"], r.get("i")):
            time.sleep(1)
            resp = fetch("https://groww.in/mutual-funds/" + s2); m = page_data(resp) if resp else None
            if resp is False or (m and str(m.get("scheme_code")) == r["c"]): break
    if resp is False:
        fail += 1; streak += 1
        if streak >= 15: LOG.append("stopped: 15 failures in a row (rate limit or block)"); break
        continue
    if not m or str(m.get("scheme_code")) != r["c"]: miss += 1; streak = 0; LOG.append(f"no match: {r['c']} {r['n'][:60]}"); continue
    streak = 0
    o = build(m)
    if sample:
        LOG.append("sample holding keys: " + json.dumps((o["hold"] or [{}])[0])[:500]); LOG.append("sample manager: " + json.dumps((o["mgr"] or [{}])[0])[:300])
        LOG.append("scalar keys: " + ", ".join(sorted(o["m"]))[:900]); sample = False
    json.dump(o, open(f, "w"), separators=(",", ":")); ok += 1
    if (ok + miss) % 50 == 0: print(f"{ok} saved, {miss} unmatched, {skip} skipped", flush=True)
LOG.append(f"done: {ok} saved, {skip} skipped (fresh), {miss} not matched, {fail} failed of {len(rows)}")
open("data/mf/g_log.txt", "w").write("\n".join(LOG[:400]) + "\n")
print("\n".join(LOG[:60]))
