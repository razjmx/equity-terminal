"""New fund offers (NFOs) from AMFI's own NFO portal: the list at portal.amfiindia.com/nfo.aspx and, for each scheme, its detail page
(nfo.aspx?intId=NNNNN) with the launch and closure dates, offer price, minimum amount, category and a link to the offer document.
Writes data/mf/nfo.json. The page labels are read by their text (label, then the value after it) so a change in the page layout does not break it;
the first lines of the log show what was read for the first two schemes. If AMFI returns no schemes at all the old file is kept."""
import json, os, re, sys, time, datetime as dt
from html.parser import HTMLParser
import urllib.request

BASE = "https://portal.amfiindia.com"
LIST_URL = BASE + "/nfo.aspx"
OUT = "data/mf/nfo.json"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
LOG = []


def log(*a):
    s = " ".join(str(x) for x in a); print(s, flush=True); LOG.append(s)


def fetch(url, tries=4):
    for t in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,*/*", "Accept-Language": "en-US,en;q=0.9"})
            with urllib.request.urlopen(req, timeout=40) as r: return r.read().decode("utf-8", "replace")
        except Exception as e:
            log(f"  {type(e).__name__} {str(e)[:80]} {url[-40:]}")
            time.sleep(2 + 3 * t)
    return None


class Text(HTMLParser):
    """text nodes in page order (scripts and styles left out) and the links"""
    def __init__(s):
        super().__init__(convert_charrefs=True); s.lines = []; s.links = []; s._skip = 0; s._href = None; s._atext = []
    def handle_starttag(s, tag, attrs):
        if tag in ("script", "style"): s._skip += 1
        if tag == "a": s._href = dict(attrs).get("href"); s._atext = []
    def handle_endtag(s, tag):
        if tag in ("script", "style") and s._skip: s._skip -= 1
        if tag == "a" and s._href is not None:
            s.links.append((s._href, " ".join("".join(s._atext).split()))); s._href = None
    def handle_data(s, d):
        if s._skip: return
        t = " ".join(d.split())
        if t:
            s.lines.append(t)
            if s._href is not None: s._atext.append(d)


def parse_page(html):
    p = Text(); p.feed(html); return p.lines, p.links


LABELS = ["mutual fund", "scheme name", "objective of scheme", "scheme type", "scheme category", "new fund launch date", "new fund earliest closure date",
          "new fund offer closure date", "indicate load separately", "offer price (rs.)", "minimum subscription amount", "for further details please visit website"]


def lab(line):
    n = line.strip().rstrip(":").strip().lower()
    for L in LABELS:
        if n == L or n.startswith(L + ":") or n == L.replace(" (rs.)", ""): return L
    return None


def fields(lines):
    """label -> value; a value is the text after the label (same cell after a colon, or the next cells) up to the next label"""
    i_sn = next((i for i, l in enumerate(lines) if lab(l) == "scheme name"), None)
    if i_sn is None: return {}
    # the detail block starts at the 'Mutual Fund' label just before 'Scheme Name'
    start = i_sn
    for j in range(i_sn - 1, max(-1, i_sn - 4), -1):
        if lab(lines[j]) == "mutual fund": start = j; break
    out = {}; cur = None
    for l in lines[start:]:
        L = lab(l)
        if L:
            cur = L; out.setdefault(cur, [])
            rest = l.split(":", 1)[1].strip() if ":" in l and l.strip().lower().startswith(L) else ""
            if rest: out[cur].append(rest)
            continue
        if cur is None: continue
        if cur == "for further details please visit website" and out[cur]: break
        if re.match(r"(click here|disclaimer|copyright|©)", l, re.I) and out.get(cur): break
        out[cur].append(l)
    return {k: " ".join(v).strip() for k, v in out.items()}


def d8(s):
    s = (s or "").strip()
    for f in ("%d-%b-%Y", "%d-%B-%Y", "%d/%m/%Y", "%d-%m-%Y", "%d %b %Y"):
        try: return dt.datetime.strptime(s[:11].strip() if f == "%d-%b-%Y" else s, f).date().isoformat()
        except Exception: pass
    m = re.search(r"(\d{1,2})[-/ ]([A-Za-z]{3})[a-z]*[-/ ](\d{4})", s)
    if m:
        try: return dt.datetime.strptime(f"{m.group(1)}-{m.group(2)[:3]}-{m.group(3)}", "%d-%b-%Y").date().isoformat()
        except Exception: pass
    return None


def num(s):
    m = re.search(r"([\d,]+(?:\.\d+)?)", s or "")
    try: return float(m.group(1).replace(",", "")) if m else None
    except Exception: return None


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    html = fetch(LIST_URL)
    if not html: log("NFO list could not be fetched; keeping the old file"); return 1
    lines, links = parse_page(html)
    ids = {}
    for href, text in links:
        m = re.search(r"nfo\.aspx\?intId=(\d+)", href or "", re.I)
        if m and m.group(1) not in ids: ids[m.group(1)] = text
    log(f"NFO list: {len(ids)} schemes: {list(ids.items())[:4]}")
    if not ids:
        log("no schemes found on the list page; first lines:", lines[:40]); (os.makedirs("data/probe", exist_ok=True), open("data/probe/nfo_log.txt", "w"))[1].write("\n".join(LOG)); return 1
    try: old = {r["id"]: r for r in json.load(open(OUT)).get("rows", [])}
    except Exception: old = {}
    rows = []; today = dt.date.today().isoformat()
    for k, (iid, nm) in enumerate(ids.items()):
        h = fetch(f"{LIST_URL}?intId={iid}")
        time.sleep(0.6)
        if not h:
            if iid in old: rows.append(old[iid])
            continue
        ls, lk = parse_page(h)
        f = fields(ls)
        if k < 2: log(f"--- {iid} read:", json.dumps(f, ensure_ascii=False)[:900])
        name = f.get("scheme name") or nm
        sid = next((BASE + "/" + href.lstrip("/") if not href.startswith("http") else href for href, t in lk if re.search(r"spages/\d+\.pdf", href or "", re.I)), f"{BASE}/spages/{iid}.pdf")
        r = {"id": iid, "name": name, "amc": f.get("mutual fund", ""), "type": f.get("scheme type", ""), "category": f.get("scheme category", ""),
             "open": d8(f.get("new fund launch date")), "close": d8(f.get("new fund offer closure date")), "early": d8(f.get("new fund earliest closure date")),
             "price": num(f.get("offer price (rs.)")), "min": num(f.get("minimum subscription amount")), "min_text": f.get("minimum subscription amount", "")[:120],
             "load": f.get("indicate load separately", "")[:240], "objective": f.get("objective of scheme", "")[:400], "site": f.get("for further details please visit website", "")[:120],
             "url": f"{LIST_URL}?intId={iid}", "sid": sid, "first_seen": (old.get(iid) or {}).get("first_seen") or today}
        if not r["name"] or not (r["open"] or r["close"]):
            log(f"  {iid}: could not read dates; read {list(f.keys())}")
            if iid in old: r = old[iid]
            else: continue                       # no dates, nothing to show
        rows.append(r)
    rows.sort(key=lambda r: (r.get("open") or "9999", r["name"]))
    json.dump({"at": dt.datetime.utcnow().isoformat(timespec="seconds") + "Z", "source": "AMFI new fund offer listing", "rows": rows}, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    with_dates = sum(1 for r in rows if r.get("open") and r.get("close"))
    log(f"NFO file written: {len(rows)} schemes, {with_dates} with open and close dates")
    os.makedirs("data/probe", exist_ok=True); open("data/probe/nfo_log.txt", "w").write("\n".join(LOG))
    return 0


if __name__ == "__main__":
    sys.exit(main())
