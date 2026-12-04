"""Probe: what does Groww's public IPO page expose (about, financials, promoters, objects, contact)? Writes data/probe/groww_ipo_log.txt
and data/probe/groww_ipo_*.json. Nothing here is used by the site."""
import json, os, re, time
try:
    from curl_cffi import requests as _cr
    requests = _cr; _IMP = {"impersonate": "chrome124"}
except Exception:
    import requests; _IMP = {}
OUT = "data/probe"; os.makedirs(OUT, exist_ok=True)
H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
     "Accept": "text/html,application/json,*/*", "Accept-Language": "en-IN,en;q=0.9"}
S = requests.Session(**_IMP); S.headers.update(H)
LOG = []


def log(*a):
    s = " ".join(str(x) for x in a); print(s, flush=True); LOG.append(s)


def outline(o, d=0, maxd=4):
    if d > maxd: return "…"
    if isinstance(o, dict): return {k: outline(v, d + 1, maxd) for k, v in list(o.items())[:50]}
    if isinstance(o, list): return [f"list[{len(o)}]", outline(o[0], d + 1, maxd)] if o else []
    return str(o)[:70]


def get(url, **kw):
    for w in (0, 6):
        time.sleep(w)
        try:
            r = S.get(url, timeout=40, **kw)
            return r
        except Exception as e:
            log(f"   ERROR {type(e).__name__}: {str(e)[:100]}")
    return None


def slugs(name):
    n = re.sub(r"\b(limited|ltd|pvt|private)\b\.?", "", name, flags=re.I)
    b = re.sub(r"[^a-z0-9]+", "-", n.lower()).strip("-")
    return [b + "-ipo", b, re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") + "-ipo"]


def page(tag, url):
    r = get(url)
    if r is None: return None
    log(f"[{tag}] {r.status_code} {len(r.text)} bytes {url}")
    if r.status_code != 200: return None
    m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', r.text, re.S)
    if not m: log("   no __NEXT_DATA__; title:", (re.search(r"<title>(.*?)</title>", r.text, re.S) or [0, ""])[1][:100]); return None
    try: j = json.loads(m.group(1))
    except Exception: log("   __NEXT_DATA__ not JSON"); return None
    pp = (j.get("props") or {}).get("pageProps") or {}
    s = json.dumps(pp, ensure_ascii=False)
    open(f"{OUT}/groww_ipo_{tag}.json", "w").write(s[:700000])
    log(f"   pageProps {len(s)} bytes; outline:", json.dumps(outline(pp), ensure_ascii=False)[:3500])
    return pp


d = json.load(open("data/mkt/ipo.json"))
T = []
for r in d.get("current") or []: T.append(("open_" + ("sme" if "SME" in str(r.get("series")) else "eq"), r.get("companyName")))
for r in (d.get("upcoming") or [])[:1]: T.append(("up", r.get("companyName")))
n = 0
for r in d.get("past") or []:
    if r.get("securityType") in ("Equity", "SME") and not re.match(r"\d", r.get("symbol") or "") and n < 2:
        T.append(("past_" + r["securityType"].lower(), r.get("companyName") or r.get("company"))); n += 1
log("targets:", T)

# 1. the IPO listing page and Groww search
page("list", "https://groww.in/ipo")
for tag, name in T[:3]:
    r = get("https://groww.in/v1/api/search/v1/entity", params={"app": "false", "page": 0, "q": name, "size": 8})
    if r is not None and r.status_code == 200:
        try:
            c = r.json().get("content") or []
            log(f"[search {tag}] {name}: {len(c)} hits; types:", [(x.get("entity_type"), x.get("title") or x.get("name")) for x in c][:8])
            if c: log("   first hit keys:", json.dumps(c[0], ensure_ascii=False)[:600])
        except Exception: log(f"[search {tag}] not JSON")
    else: log(f"[search {tag}] status", getattr(r, "status_code", None))
    time.sleep(1)

# 2. IPO page by guessed slug
for tag, name in T:
    if not name: continue
    got = False
    for sl in slugs(name):
        if page(f"{tag}", f"https://groww.in/ipo/{sl}") is not None: got = True; break
        time.sleep(1)
    if not got: log(f"[{tag}] no page found for {name}")
open(f"{OUT}/groww_ipo_log.txt", "w").write("\n".join(LOG))
