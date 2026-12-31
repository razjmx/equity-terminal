"""New fund offers (NFOs) from AMFI's own NFO portal: the list at portal.amfiindia.com/nfo.aspx and, for each scheme, its detail page
(nfo.aspx?intId=NNNNN) with the launch and closure dates, offer price, minimum amount, category and a link to the offer document.
Writes data/mf/nfo.json. The page labels are read by their text (label, then the value after it) so a change in the page layout does not break it;
the first lines of the log show what was read for the first two schemes. If AMFI returns no schemes at all the old file is kept.
AMFI takes an offer's page down once it closes, so offers that leave the list are kept here for KEEP_DAYS after closing ("Recently closed" on the site)."""
import json, os, re, sys, time, datetime as dt
from html.parser import HTMLParser
import urllib.request, subprocess, tempfile

BASE = "https://portal.amfiindia.com"
LIST_URL = BASE + "/nfo.aspx"
OUT = "data/mf/nfo.json"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
LOG = []
KEEP_DAYS = 184      # about 6 months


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


def fetch_bytes(url, tries=3, limit=25_000_000):
    for t in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/pdf,*/*"})
            with urllib.request.urlopen(req, timeout=60) as r: return r.read(limit)
        except Exception as e:
            log(f"  pdf {type(e).__name__} {str(e)[:60]} {url[-30:]}"); time.sleep(2 + 3 * t)
    return None


def pdf_text(b, pages=40):
    """text of the first pages of a PDF: pdftotext when present, else pypdf"""
    with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as f: f.write(b); fn = f.name
    try:
        try:
            out = subprocess.run(["pdftotext", "-layout", "-f", "1", "-l", str(pages), fn, "-"], capture_output=True, timeout=90)
            t = out.stdout.decode("utf-8", "replace")
            if len(t.strip()) > 200: return t
        except Exception: pass
        try:
            import pypdf
            rd = pypdf.PdfReader(fn); return "\n".join((rd.pages[i].extract_text() or "") for i in range(min(pages, len(rd.pages))))
        except Exception as e:
            log("  no pdf reader:", type(e).__name__); return ""
    finally:
        try: os.unlink(fn)
        except Exception: pass


def clean(x, n=300):
    return re.sub(r"\s+", " ", x or "").strip(" :-–.,;")[:n]


SID_V = 2          # raise this when the reading rules below change: documents are then read again
LEVEL = r"(Low to Moderate|Moderately High|Very High|Moderate|High|Low)"


def sid_fields(t):
    """benchmark, fund managers, exit load, riskometer, expense ratio, allocation from the scheme information document.
    A value is kept only when it has the exact shape expected. A missing value is fine, a wrong one is not."""
    o = {}; flat = re.sub(r"[ \t\xa0]+", " ", t or ""); one = re.sub(r"\s+", " ", flat)
    m = re.search(r"\bBenchmark(?: Index)?\s*(?:\((?:Total Return Index|TRI)\))?\s*[:\-]?\s*((?:Nifty|NIFTY|BSE|S&P|NSE|CRISIL|MSCI)\b[^.;:]{0,90}?(?:\(?TRI\)?|Total Return Index|\bIndex)(?: \(?TRI\)?)?)(?=[\s.,;)]|$)", one)
    if m: o["benchmark"] = clean(m.group(1), 120)
    w = re.search(r"WHO MANAGES THE SCHEME", one, re.I)
    if w:
        names = re.findall(r"\b(?:Mr|Ms|Mrs|Dr)\.? ((?:[A-Z][a-z]+|[A-Z]\.?)(?: (?:[A-Z][a-z]+|[A-Z]\.?)){1,3})", one[w.end():w.end() + 3000])
        names = [n for n in dict.fromkeys(x.strip() for x in names) if not re.search(r"(?i)fund|index|scheme|limited|name|asset|manag", n)]
        if names: o["managers"] = ", ".join(names[:4])
    for m in re.finditer(r"Exit Load\s*[:\-]?\s*([^\n]{3,260}(?:\n[^\n]{3,160})?)", flat, re.I):
        v = clean(re.split(r"(?i)exit load\s*[:\-]\s*", m.group(1))[-1], 300)
        if re.match(r"(?i)nil\b", v) or (re.search(r"\d ?%", v) and re.search(r"(?i)redeem|redemption|switch|allotment", v)): o["exit_load"] = v; break
    m = re.search(r"risk of the scheme is (?:at )?(?:an? )?" + LEVEL + r"\b", one, re.I)
    if m: o["risk"] = m.group(1).title()
    m = re.search(r"(?:estimated that|AMC (?:may|will|can) charge)[^.%]{0,80}?up ?to ([0-3](?:\.\d+)?) ?% [^.]{0,40}?daily net assets", one, re.I)
    if m: o["expense"] = f"Up to {m.group(1)}%"
    aa = re.search(r"Asset Allocation[^\n]*\n((?:[^\n]*\n){1,14})", flat, re.I)
    if aa:
        rows = []
        for ln in aa.group(1).split("\n"):
            m = re.search(r"^\s*([A-Z][^%]{5,109}?)\s+(\d{1,3}\s*%?\s*(?:to|-|–)\s*\d{1,3}\s*%)\s*(?:(?:Low|Medium|High|Moderate|Very High)[^\n]*)?$", ln)
            if m: rows.append({"instrument": clean(m.group(1), 110), "range": clean(m.group(2), 30)})
        if rows: o["allocation"] = rows[:8]
    return o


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
    rows = []; today = dt.date.today().isoformat(); pdfs_done = 0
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
             "load": f.get("indicate load separately", "")[:240], "objective": f.get("objective of scheme", "")[:900], "site": f.get("for further details please visit website", "")[:120],
             "url": f"{LIST_URL}?intId={iid}", "sid": sid, "first_seen": (old.get(iid) or {}).get("first_seen") or today}
        o = old.get(iid) or {}
        if o.get("sid_done") == SID_V and o.get("sid") == sid:
            for k2 in ("benchmark", "managers", "exit_load", "risk", "expense", "allocation", "sid_done"):
                if k2 in o: r[k2] = o[k2]
        elif (r["open"] or r["close"]) and pdfs_done < 12:
            pdfs_done += 1
            b = fetch_bytes(sid); time.sleep(0.6)
            t = pdf_text(b) if b else ""
            sf = sid_fields(t) if t else {}
            r.update(sf)
            if t: r["sid_done"] = SID_V            # an unreadable document is tried again next run
            log(f"  {iid} offer document: {len(b or b'')//1024} KB, {len(t)} chars, read {sorted(sf.keys())}")
            if t and "managers" not in sf: w = re.search(r"WHO MANAGES THE SCHEME", t, re.I); log("   manager text:", " ".join(t[w.start():w.start() + 420].split()) if w else "section not found")
            if pdfs_done <= 2: log("   sample:", json.dumps(sf, ensure_ascii=False)[:700])
        if not r.get("exit_load") and r["load"]: r["exit_load"] = clean(r["load"], 300)
        if not r["name"] or not (r["open"] or r["close"]):
            log(f"  {iid}: could not read dates; read {list(f.keys())}")
            if iid in old: r = old[iid]
            else: continue                       # no dates, nothing to show
        rows.append(r)
    # offers no longer on AMFI's list: closed. Keep them for KEEP_DAYS. One that left before its planned closing date closed early (or was withdrawn).
    cut = (dt.date.today() - dt.timedelta(days=KEEP_DAYS)).isoformat(); yday = (dt.date.today() - dt.timedelta(days=1)).isoformat()
    have = {r["id"] for r in rows}; kept = 0
    for iid, o in old.items():
        if iid in have or iid in ids or not o.get("close") or (o.get("open") or "") > today: continue
        if o["close"] >= today: o = dict(o, planned_close=o["close"], close=max(yday, o.get("open") or yday))
        if o["close"] < cut: continue
        rows.append(o); kept += 1
    log(f"closed offers kept: {kept}")
    rows.sort(key=lambda r: (r.get("open") or "9999", r["name"]))
    json.dump({"at": dt.datetime.utcnow().isoformat(timespec="seconds") + "Z", "source": "AMFI new fund offer listing", "rows": rows}, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    with_dates = sum(1 for r in rows if r.get("open") and r.get("close"))
    log(f"NFO file written: {len(rows)} schemes, {with_dates} with open and close dates")
    os.makedirs("data/probe", exist_ok=True); open("data/probe/nfo_log.txt", "w").write("\n".join(LOG))
    return 0


if __name__ == "__main__":
    sys.exit(main())
