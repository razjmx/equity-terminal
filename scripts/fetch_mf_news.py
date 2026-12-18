"""Mutual fund news headlines (titles and links only) from Google News RSS.
Per fund: the biggest direct-plan funds by fund size (N, default 500) -> data/mf/news/<AMFI code>.json
Industry: SEBI, AMFI, SIP flows, NFOs                                   -> data/mf/news/_general.json
Old headlines are kept for KEEP_DAYS so a failed run never empties a page. Writes data/mf/news_log.txt."""
import os, re, json, time, html, email.utils, urllib.parse, datetime
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
import requests

N = int(os.environ.get("N") or 2500)
KEEP_DAYS, PER_FUND = 30, 25
UA = {"User-Agent": "Mozilla/5.0 (compatible; EquityTerminal/1.0)"}
IN = "hl=en-IN&gl=IN&ceid=IN:en"
now = datetime.datetime.now(datetime.timezone.utc)
OUT = "data/mf/news"; os.makedirs(OUT, exist_ok=True)
LOG = [f"{now:%Y-%m-%d %H:%M} UTC, target {N} funds"]

def parse(b):
    out = []
    for it in ET.fromstring(b).iter("item"):
        t = html.unescape(it.findtext("title") or "").strip()
        link = (it.findtext("link") or "").strip()
        src = html.unescape(it.findtext("source") or "").strip()
        if src and t.endswith(" - " + src): t = t[: -len(src) - 3].strip()
        try:
            d = email.utils.parsedate_to_datetime(it.findtext("pubDate"))
            if d.tzinfo is None: d = d.replace(tzinfo=datetime.timezone.utc)
        except Exception: continue
        if t and link: out.append({"t": t[:220], "u": link, "s": src[:40], "d": d.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")})
    return out

def fetch(q, tries=2):
    url = "https://news.google.com/rss/search?q=" + urllib.parse.quote(q + " when:30d") + "&" + IN
    for i in range(tries):
        try:
            r = requests.get(url, headers=UA, timeout=20)
            if r.status_code == 200: return parse(r.content)
            if r.status_code in (429, 503): time.sleep(5 * (i + 1))
        except Exception: time.sleep(2)
    return None

def merge(old, new, cap):
    seen, res = set(), []
    cut = (now - datetime.timedelta(days=KEEP_DAYS)).strftime("%Y-%m-%dT%H:%MZ")
    for x in sorted((new or []) + (old or []), key=lambda x: x["d"], reverse=True):
        k = re.sub(r"\W+", "", x["t"].lower())[:70]
        if k in seen or x["d"] < cut: continue
        seen.add(k); res.append(x)
    return res[:cap]

def load(p):
    try: return json.load(open(p, encoding="utf-8"))
    except Exception: return None

# industry news
items, ok = [], 0
for q in ("SEBI mutual fund rules", "AMFI mutual fund industry SIP inflows", "mutual fund NFO launch", "mutual funds India equity inflows"):
    r = fetch(q); time.sleep(0.6)
    if r is not None: ok += 1; items += r
old = (load(f"{OUT}/_general.json") or {}).get("items", [])
json.dump({"updated": f"{now:%Y-%m-%d %H:%M}", "items": merge(old, items, 60)}, open(f"{OUT}/_general.json", "w", encoding="utf-8"), separators=(",", ":"))
LOG.append(f"industry: {ok}/4 searches")

# per fund
IX = json.load(open("data/mf/index.json"))
try: AUM = json.load(open("data/mf/extra.json")).get("aumc", {})
except Exception: AUM = {}
rows = [r for r in IX["rows"] if r.get("p") == "D" and not re.search(r"\bETF\b|exchange traded", r["n"], re.I)]
rows.sort(key=lambda r: -(AUM.get(r["c"]) or 0) if AUM.get(r["c"]) else 1e12 - (r.get("y3") or 0))
rows = rows[:N]
state = {"fail": 0, "stop": False}

def core(n):
    n = re.sub(r"\s*-\s*(direct|regular).*$", "", n, flags=re.I)
    n = re.sub(r"\b(growth|option|plan)\b", "", n, flags=re.I)
    return re.sub(r"\s+", " ", n).strip(" -")

def one(r):
    if state["stop"]: return r["c"], None
    res = fetch(f'"{core(r["n"])}" (fund OR NAV OR SIP OR NFO OR "fund manager")')
    time.sleep(0.4)
    if res is None:
        state["fail"] += 1
        if state["fail"] >= 25: state["stop"] = True
    else: state["fail"] = 0
    return r["c"], res

done = got = 0
with ThreadPoolExecutor(max_workers=4) as ex:
    for c, res in ex.map(one, rows):
        if res is None: continue
        old = (load(f"{OUT}/{c}.json") or {}).get("items", [])
        merged = merge(old, res, PER_FUND)
        if merged:
            json.dump({"items": merged}, open(f"{OUT}/{c}.json", "w", encoding="utf-8"), separators=(",", ":")); got += 1
        done += 1
LOG.append(f"funds: {done} searched, {got} with headlines" + ("; stopped early after repeated failures" if state["stop"] else ""))
open("data/mf/news_log.txt", "w").write("\n".join(LOG) + "\n")
print("\n".join(LOG))
