"""New orders won by NSE-listed companies, read from their own exchange filings.
NSE's announcements list gives the filings; the value, customer and period are read from the PDF, where SEBI's standard format asks for them
("Name of the entity awarding the order", "Time period", "Broad consideration or size of the order"). Tax, court and penalty orders are left out, and so are orders a company gives to others.
Writes data/orders.json {"at", "rows": [{s symbol, n name, d date, t time, v value in Rs crore or null, w value as written, c customer, h what it is, p period, x 1 = foreign customer, l 1 = lowest bidder only,
                                        q value as % of last year's sales, k 1 = value needs checking, u link to the filing}]} and data/orders_log.txt
DAYS = how far back a first run goes (90); MINUTES = time allowed: newest filings first, the rest next time."""
import datetime as dt, io, json, os, re, time
try:
    from curl_cffi import requests; IMP = {"impersonate": "chrome"}
except Exception:
    import requests; IMP = {}

OUT, KEEP = "data/orders.json", 180
NSE = "https://www.nseindia.com"; PAGE = NSE + "/companies-listing/corporate-filings-announcements"
H = {"Accept": "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9", "Referer": PAGE}
LOG = []

# ---------- reading one filing ----------
CUR = r"(?:₹|`|\brs\.?|\binr\.?|\brupees|\busd|\bus\s?\$|\$|\beuros?|€|\beur|\bgbp|£|\baed)"
UNIT = r"(?:crores?|crs?\b\.?|lakhs?|lacs?|million|mln|mn|billion|bn)"
AMT = re.compile(rf"(?P<c>{CUR})?\s*(?P<n>\d(?:\d|,\s?(?=\d))*(?:\.\d+)?)\s*(?:/-)?\s*(?P<u>{UNIT})?(?P<c2>\s*(?:usd|us\s?dollars?|euros?))?", re.I)
FX = {"usd": 90.0, "eur": 100.0, "gbp": 115.0, "aed": 24.5}            # replaced by the site's own rates when they are there
NOT_ORDER = re.compile(r"\b(gst (?:order|demand|authorit|department|dept|act|appeal)|(?:under|from) (?:the )?[a-z ]{0,25}gst|(?:order|demand)[^.]{0,50}(?<!excl. )(?<!incl. )(?<!\()\bgst (?:auth|dep|off)|goods and services? tax act|income[- ]tax|tax (?:authorit|demand|officer|department)|excise|customs|vat|demand (?:order|notice)|show cause|penalt|adjudicat|assessment order|\(?appeal\)? order|from the authority|appellate|tribunal|nclt|nclat|high court|supreme court|litigation|arbitra|revocation|prohibition order|order[- ]in[- ](?:original|appeal)|regulation 30.{0,40}(?:fine|penalty)|sebi order|cci order|stay order|seizure|insolvency|occupancy certificate)", re.I)
WON = re.compile(r"(?:receiv|bag|secur|award|\bwon\b|\bwins?\b|winning|obtain|emerg)\w*.{0,90}?(?:\border|contract|letters? of (?:award|acceptance|intent)|\blo[ai]\b|\bloa|\bloi)|(?:\border|contract|letters? of (?:award|acceptance|intent)|\blo[ai]\b).{0,60}?(?:receiv|bagg|secur|award|\bwon\b)", re.I)
KIND = re.compile(r"(?:bagging|receiving|awarding).{0,20}(?:order|contract)|award of order|receipt of order", re.I)
SIZE = re.compile(r"(?:broad|total|approximate|overall)?\s*(?:commercial )?(?:consideration|contract value)(?: or | and |\s*/\s*| for (?:the )?)?(?:size|value|order|contract)?[^.₹\d]{0,70}?(?:order|contract)\s*\(?s?\)?\s*/?\s*(?:contract\s*\(?s?\)?)?", re.I)
STOP = re.compile(r"whether (?:the )?promoter|whether the order|applicable gst|related party|if yes, nature|rationale and benefit", re.I)


def flat(t): return re.sub(r"\s+", " ", re.sub(r"<br\s*/?>|[|*#`_]|-{3,}", " ", t or "").replace("\u00a0", " ")).strip()


def crore(m):
    """one amount -> Rs crore, or None when it is not clearly money"""
    try: n = float(re.sub(r"[,\s]", "", m["n"]))
    except ValueError: return None
    c = (m["c"] or m["c2"] or "").lower().replace(" ", "").strip("."); u = (m["u"] or "").lower().strip(".")
    fx = FX["usd"] if c in ("usd", "us$", "$", "usdollar", "usdollars") else FX["eur"] if c.startswith(("eur", "€")) else FX["gbp"] if c in ("gbp", "£") else FX["aed"] if c == "aed" else None
    if u.startswith("cr"): v = n * (fx or 1)
    elif u.startswith(("lakh", "lac")): v = n / 100 * (fx or 1)
    elif u.startswith("m"): v = n / 10 * (fx or 1)
    elif u.startswith("b"): v = n * 100 * (fx or 1)
    elif not c: return None
    elif n >= 1e5 or (fx and n >= 1e4): v = n / 1e7 * (fx or 1)
    else: return None
    return v if 0.001 <= v < 5e5 else None


def amounts(t, a=0, b=None):
    out = []
    for m in AMT.finditer(t, a, len(t) if b is None else b):
        v = crore(m)
        if v is not None: out.append((m.start(), v, t[m.start():m.end()].strip(" ,.-/")))
    return out


RANGE = re.compile(rf"(?P<c>{CUR})?\s*(?P<n>\d[\d,]*(?:\.\d+)?)\s*(?P<u1>{UNIT})?\s*(?:[^\w\s.,;:()/+&%]{{1,3}}|to|and)\s*(?:{CUR})?\s*\d[\d,]*(?:\.\d+)?\s*(?P<u>{UNIT})", re.I)
RULES = 3                                                              # raise when the reading of values changes: filings whose value is missing or marked for checking are then read once more


def ranges(t):
    """"Rs. 100 - 150 Crore", "Rs. 50 to 60 Crore", "between Rs. 50 and 60 Crore"; two orders joined by "and" are not a range"""
    return [g for g in RANGE.finditer(t) if not re.search(r"\d\D*\band\b", g[0], re.I) or re.search(r"between\s*$", t[:g.start()], re.I)]


def value(t):
    """(Rs crore, as written, needs checking)"""
    boxes = []
    for m in SIZE.finditer(t):                                          # a range ("Rs. 100 - 150 Crore"): the lower end, marked for checking; an amended contract: only what was added, where that is stated
        e = STOP.search(t, m.end()); box = t[m.end():min(e.start(), m.end() + 1000) if e else m.end() + 260]; g, A = next(iter(ranges(box)), None), amounts(box)
        if g and A and g.start() <= A[0][0]:
            x = AMT.match(f"{g['c'] or 'Rs.'} {g['n']} {g['u1'] or g['u']}"); v = crore(x) if x else None
            if v is not None: return v, g[0].strip(" ,.-"), 1
        if A and re.search(r"amended|revised", box[:A[0][0]], re.I):
            z = re.search(r"additional[^.;]{0,160}?(?:valued at|worth|value of|amounting to)", t, re.I); B = amounts(t, z.end(), z.end() + 60) if z else []
            return (B[0][1], B[0][2], 1) if B else (A[0][1], A[0][2], 1)
        if A and re.search(r"project cost|capex|capital expenditure|estimated cost", box[:A[0][0]], re.I): return A[0][1], A[0][2], 1
    for m in SIZE.finditer(t):
        e = STOP.search(t, m.end()); end = min(e.start(), m.end() + 1000) if e else m.end() + 260; A = amounts(t, m.end(), end)
        if A:
            tot = [x for x in A if re.search(r"(?:total|aggregat|grand)\D{0,60}$", t[max(m.end(), x[0] - 75):x[0]], re.I)]; own = [x for x in A if re.search(r"(?:our|company'?s|jv) share\W{0,6}$|share of [^.]{0,40}$", t[max(0, x[0] - 50):x[0]], re.I)]
            boxes.append((own or tot or A)[0])
    bad = re.compile(r"cumulative|order ?book|order inflows?|confirmed orders|\bbids?\b|pipeline|as on date|turnover|revenue|deposit|emd|net worth|capital|cost of|l-?1 ", re.I); body = []
    for x in amounts(t):
        pre = t[max(0, x[0] - 130):x[0]]; cut = re.split(r"(?<=[a-z\)])\. (?=[A-Z])|; ", pre)[-1]
        if bad.search(cut): continue
        if re.search(r"aggregat|total(?:l?ing|\s+(?:order|contract|size|value|of)|\b)", cut, re.I): body.append((2, x))
        elif re.search(r"(?:secur|bag|receiv|win|won)\w*\s+(?:an?\s+|new\s+)*$", cut, re.I) and re.match(r"[^.]{0,60}(?:order|contract|agreement|deal)", t[x[0] + len(x[2]):].lstrip(" ./-"), re.I): body.append((1, x))
        elif re.search(r"(?:orders?|contracts?|award|loa|loi)\b.{0,90}$", cut, re.I) and re.search(r"worth|valu|amount|of(?: approx\w*| about| around| ~)?\s*$|for\s*$|secured?\s+an?\s*$", cut[-60:], re.I): body.append((1, x))
    agg = next((x for k, x in body if k == 2), None)
    if len(boxes) == 1:
        b = boxes[0]                                                  # several orders, each with its own annexure: the first page gives the total
        if agg and b[1] * 1.02 < agg[1] <= b[1] * 12 and re.search(r"receiv|secur|award|bagg", t[max(0, agg[0] - 260):agg[0]], re.I): return agg[1], agg[2], 0
        return b[1], b[2], 0
    if len(boxes) > 1:
        top = max(boxes, key=lambda x: x[1])
        if agg and agg[1] >= top[1] * .999: return agg[1], agg[2], 0
        same = max(b[1] for b in boxes) <= min(b[1] for b in boxes) * 1.005
        return (top[1], top[2], 0) if same else (sum(b[1] for b in boxes), f"{len(boxes)} orders added up", 1)
    best = agg or next((x for k, x in body), None)
    G = [g for g in ranges(t) if g["c"] or g["u1"]] if best else []
    if any(g.start() <= best[0] < g.end() for g in G):                 # the amount is the upper end of a range: the first range that is about an order, not a later package, and its lower end
        for g in G:
            pre = re.split(r"(?<=[a-z\)])\. (?=[A-Z])", t[max(0, g.start() - 160):g.start()])[-1]; x = AMT.match(f"{g['c'] or 'Rs.'} {g['n']} {g['u1'] or g['u']}"); v = crore(x) if x else None
            if v is not None and re.search(r"order|contract|project|award", pre, re.I) and not re.search(r"will be award|to be awarded", t[g.end():g.end() + 60], re.I): return v, g[0].strip(" ,.-"), 1
        return None, "", 0
    return (best[1], best[2], 0 if agg else 1) if best else (None, "", 0)


def field(t, start, stop, n=120):
    m = re.search(start, t, re.I)
    if not m: return ""
    e = re.search(stop, t[m.end():m.end() + 600], re.I); v = t[m.end():m.end() + (e.start() if e else 0)]
    v = re.sub(r"^[()s\s]*(?:/\s*(?:contract|order|letter of (?:award|acceptance|intent))\s?\(?\s?(?:s|loa|loi)?\s?\)?)+", "", v, flags=re.I)
    v = re.split(r"\s\d{1,2}\.\s+[A-Z]|\s\S+@\S+|\swww\.|\s\+91", v)[0]
    v = re.sub(r"^[\s;:,.)\]-]+|(?:\b[a-z]\s*[\).]|\(?[ivx]+\)|\b\d{1,2}\s*[\).])?\s*$", "", v.strip(), flags=re.I).strip(" ;:-."); v = re.sub(r"\s\d{1,2}$|\s*\([^)]{0,3}$", "", v) if not re.search(r"(?:month|year|day|20\d\d)", v[-12:], re.I) else v
    return v if len(v) <= n else v[:n].rsplit(" ", 1)[0] + "…"


def read(text, title=""):
    """a filing's text -> dict, or None when it is not an order the company won"""
    t = flat(text); head = flat(title); std = re.search(r"(?:entity|customer|authority|party)[^.]{0,30}awarding|placing the order", t, re.I)
    if re.search(r"entity to (?:which|whom) (?:the )?order|to whom the (?:order|contract)", t, re.I) and not std: return None
    if not std and NOT_ORDER.search(head + " " + t[:2500]): return None
    if std and re.search(r"penalty (?:of|imposed)|demand order", t[:2500], re.I) and not SIZE.search(t): return None
    if not std and not WON.search(head + " " + t[:2500]): return None
    v, w, k = value(t); END = r"significant terms|whether (?:the )?(?:order|contract|domestic)|nature of (?:the )?order|broad |time period|brief details|\b[bB]\s*[\).]\s"
    c = field(t, r"name of (?:the )?(?:entity|customer|client|party|authority)[^.;:]{0,20}?(?:awarding|placing)[^.;:|]{0,45}?(?:contract\s*\(?\s?s?\s?\)?|order\s*\(?s?\)?(?!\s*(?:/|\(|or|and)))", END, 500)
    if re.search(r"confiden|not be(?:ing)? disclos|cannot be disclos|cannot disclose", c, re.I): c = "Not disclosed"
    if len(c) > 120: c = c[:120].rsplit(" ", 1)[0] + "…"
    p = field(t, r"(?:time period|period)[^.;:]{0,45}?(?:is )?to be executed|time period for execution of the order\s*/\s*contract|time period[^.;:]{0,30}?associated with the order\(?s?\)?/?(?:contract\(?s?\)?)?", r"broad|(?:total |overall )?consideration|size of|whether|contract value", 70)
    dom = field(t, r"domestic\s*(?:or|/)\s*international(?: entit(?:y|ies))?", r"nature of|significant|time period|whether", 60)
    return {"v": None if v is None else round(v, 2), "w": w[:60], "k": k, "c": c, "p": p, "x": 1 if re.search(r"international|foreign|overseas", dom, re.I) and not re.search(r"domestic", dom, re.I) else 0,
            "l": 1 if re.search(r"lowest bidder|\bL-?\s?1\b\)? bidder|emerged as (?:the )?L-?1", head + " " + t[:1500], re.I) else 0}


def tidy(c, p):
    """customer and period as shown: without form labels, page numbers, repeated names"""
    fix = lambda t: re.sub(r"\s+", " ", (t or "").replace("\u019f", "ti").replace("\u01a9", "tt")).strip()
    c = fix(c); c = re.sub(r"^(?:/\s*(?:letter of (?:award|intent|acceptance)|statutory approval|contract|order)s?\s*(?:\((?:loa|loi)s?\))?\s*|awarded by\s*[-:]?\s*|name\s*[:-]\s*)+", "", c, flags=re.I)
    if re.search(r"(?:^|\bname )not disclosed|^confidential|not be disclosed", c, re.I): c = "Not disclosed"
    c = re.sub(r"(?<=[\w.)])\s[a-z]$", "", c); m = re.match(r"(.{8,}?)[\s,]+\1[\s,.]*$", c); c = m[1] if m else c
    if len(re.sub(r"[^A-Za-z]", "", c)) < 3: c = ""
    p = fix(p); p = re.split(r"\s*(?:Regd\.? Off|Registered Office|CIN\b|Size / value|\d\s+Size )", p)[0]; p = re.sub(r"(?<=[A-Za-z)0-9.])\s(?:\d|[a-z])$", "", p); m = re.match(r"(\d+ \w+)\s+\1$", p, re.I); p = m[1] if m else p
    return c, "" if re.fullmatch(r"\W*|na|n\.a\.?|not applicable", p, re.I) else p


# ---------- NSE ----------
def main():
    S = requests.Session(**IMP); S.headers.update(H); t0 = time.time(); limit = float(os.environ.get("MINUTES", "20")) * 60; now = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=5, minutes=30)
    def warm():
        for u in (NSE + "/", PAGE):
            try: S.get(u, timeout=25)
            except Exception: pass
            time.sleep(1)
    def api(u):
        why = ""
        for i in range(3):
            try:
                r = S.get(u, timeout=45); why = f"HTTP {r.status_code}"
                if r.status_code == 200: return r.json()
            except Exception as e: why = repr(e)[:80]
            time.sleep(2 + 2 * i); warm()
        LOG.append(f"no answer: {u[-60:]} {why}"); return None
    try: old = json.load(open(OUT))
    except Exception: old = {"rows": [], "seen": []}
    try:
        g = json.load(open("data/glob/global.json"))["groups"]
        for x in (y for L in g.values() for y in L):
            for k in FX:
                if x["s"] == k.upper() + "INR=X" and x.get("px"): FX[k] = float(x["px"])
    except Exception: pass
    if old.get("rules", 1) < RULES:
        again = {r["u"] for r in old["rows"] if r["k"] or r["v"] is None}; old["rows"] = [r for r in old["rows"] if r["u"] not in again]; old["seen"] = [u for u in old.get("seen", []) if u not in again]; old["more"] = 1
        LOG.append(f"{len(again)} filings are read again with the new rules")
    seen = set(old.get("seen", [])); days = int(os.environ.get("DAYS", "90")); last = max((r["d"] for r in old["rows"]), default=""); start = now.date() - dt.timedelta(days=days)
    if last and not old.get("more"): start = max(start, dt.date.fromisoformat(last) - dt.timedelta(days=4))
    warm(); cand, total, fails, b = [], 0, 0, now.date()
    while b >= start:
        a = max(start, b - dt.timedelta(days=6)); j = api(f"{NSE}/api/corporate-announcements?index=equities&from_date={a:%d-%m-%Y}&to_date={b:%d-%m-%Y}"); L = j if isinstance(j, list) else (j or {}).get("data") or []
        if j is None: fails += 1
        if L and not total: LOG.append("sample: " + json.dumps(L[0], ensure_ascii=False)[:600])
        total += len(L)
        for x in L:
            kind, txt, url = str(x.get("desc") or ""), str(x.get("attchmntText") or ""), str(x.get("attchmntFile") or "")
            if not url.lower().startswith("https://") or not url.lower().endswith(".pdf") or url in seen: continue
            if KIND.search(kind) or (re.search(r"update|press release|general|others?$", kind, re.I) and WON.search(txt) and not NOT_ORDER.search(txt)): cand.append((str(x.get("sort_date") or x.get("an_dt") or ""), x, kind, txt, url))
        b = a - dt.timedelta(days=1); time.sleep(0.8)
    if not total: LOG.append("NSE gave no list: the file was kept as it is"); return finish(None)
    cand.sort(key=lambda z: z[0], reverse=True); rows, n = [], {"read": 0, "no text": 0, "not an order": 0, "no value": 0, "no file": 0}; done = []; left = 0
    try: from pypdf import PdfReader
    except Exception as e: LOG.append(f"pypdf missing: {e!r}"); return finish(None)
    import logging; logging.getLogger("pypdf").setLevel(logging.CRITICAL)
    sales = {}
    def yearly(s):
        if s not in sales:
            try:                                                         # the last four quarters filed with NSE; Yahoo's last year only when NSE has none
                q = json.load(open(f"data/nsefin/{s.replace('&', '_')}.json")); L = [z["inc"] for z in q["q"][-4:]]
                if len(L) == 4 and q.get("unit") == "lakh" and min(L) > 0: sales[s] = sum(L) / 100; return sales[s]
            except Exception: pass
            try:
                t = json.load(open(f"data/statements/{s.replace('&', '_') if not os.path.exists(f'data/statements/{s}.json') else s}.json"))["annual_income"]; sales[s] = next(v for v in reversed(dict(t["rows"])["Total Revenue"]) if v) / 1e7
            except Exception: sales[s] = None
        return sales[s]
    for i, (when, x, kind, txt, url) in enumerate(cand):
        if time.time() - t0 > limit: left = len(cand) - i; break
        try:
            r = S.get(url, timeout=60)
            if r.status_code != 200 or r.content[:4] != b"%PDF": raise ValueError(r.status_code)
            pdf = PdfReader(io.BytesIO(r.content)); text = " ".join((q.extract_text() or "") for q in pdf.pages[:6])
        except Exception as e:
            n["no file"] += 1
            if n["no file"] <= 3: LOG.append(f"{url[-50:]}: {e!r}"[:140])
            continue
        done.append(url); time.sleep(0.35); m = re.match(r"(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d)", when)
        if not m:
            try: z = dt.datetime.strptime(str(x.get("an_dt"))[:17], "%d-%b-%Y %H:%M"); d, tm = z.strftime("%Y-%m-%d"), z.strftime("%H:%M")
            except Exception: continue
        else: d, tm = m.groups()
        if len(flat(text)) < 200:
            n["no text"] += 1                                        # a scanned filing: shown without figures, if its title says it is an order
            if NOT_ORDER.search(txt) or not KIND.search(kind): continue
            o = {"v": None, "w": "", "k": 0, "c": "", "p": "", "x": 0, "l": 0}; v, w, k = value(flat(txt)); o.update(v=None if v is None else round(v, 2), w=w[:60], k=k)
        else: o = read(text, txt)
        if not o: n["not an order"] += 1; continue
        n["read"] += 1; s = str(x.get("symbol") or "").strip()
        if o["v"] is None:
            v, w, k = value(flat(txt)); o.update(v=None if v is None else round(v, 2), w=w[:60], k=k)
        if o["v"] is None: n["no value"] += 1
        y = yearly(s); o["q"] = round(o["v"] / y * 100, 1) if o["v"] is not None and y and y > 1 else None
        if o["q"] is not None and o["q"] > 300: o["k"] = 1
        h = re.sub(r"^.{0,90}?has informed the exchange (?:about|regarding|that)\s*", "", flat(txt), flags=re.I).strip(" '\".")
        rows.append({"s": s, "n": str(x.get("sm_name") or s), "d": d, "t": tm, **o, "h": "" if KIND.fullmatch(h) or len(h) < 12 or re.fullmatch(r"bagging/receiving of orders/contracts", h, re.I) else h[:220], "u": url})
    R = rows + old["rows"]; R.sort(key=lambda r: (r["d"], r["t"]), reverse=True); keep = []; lim = (now.date() - dt.timedelta(days=KEEP)).isoformat()
    for r in R:
        r["c"], r["p"] = tidy(r["c"], r["p"]); y = yearly(r["s"]); r["q"] = round(r["v"] / y * 100, 1) if r["v"] is not None and y and y > 1 else None
        if r["q"] is not None and r["q"] > 300: r["k"] = 1
    for r in R:                                                       # a corrected or repeated filing of the same order: the newest stays
        if r["d"] < lim or any(k["u"] == r["u"] or (k["s"] == r["s"] and k["v"] and r["v"] and abs(k["v"] / r["v"] - 1) < .005 and abs((dt.date.fromisoformat(k["d"]) - dt.date.fromisoformat(r["d"])).days) <= 10) for k in keep): continue
        keep.append(r)
    LOG.append(f"{total} announcements since {start}, {len(cand)} looked at, {n}, {left} left for the next run, {fails} requests failed"); LOG.extend(f"   {r['d']} {r['s']}: {r['v']} cr ({r['w']}) | {r['c'][:50]} | {r['p'][:30]}" for r in rows[:40])
    finish({"at": now.strftime("%Y-%m-%d %H:%M"), "rows": keep, "seen": (done + list(old.get("seen", [])))[:6000], "more": 1 if left or fails else 0, "rules": RULES})


def finish(o):
    if o: json.dump(o, open(OUT, "w"), separators=(",", ":"), ensure_ascii=False)
    open("data/orders_log.txt", "w").write(f"Run (UTC): {dt.datetime.now(dt.timezone.utc):%Y-%m-%d %H:%M}\n" + "\n".join(LOG) + "\n"); print("\n".join(LOG))
    if not o: raise SystemExit(1)


if __name__ == "__main__": main()
