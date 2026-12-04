"""Company information for each IPO from the public Groww IPO page (JSON embedded in the page): about the company, financials,
strengths and risks, KPIs, contacts, ways to apply. Writes data/mkt/ipo_groww/<SYMBOL>.json. Runs after fetch_ipo_detail.py in the
same workflow (it reads the symbols from data/mkt/ipo_detail/). Unofficial source: it can change, so every field is optional on the site."""
import json, os, re, time, html as _h
try:
    from curl_cffi import requests as _cr
    requests = _cr; _IMP = {"impersonate": "chrome124"}
except Exception:
    import requests; _IMP = {}
OUT = "data/mkt/ipo_groww"
H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
     "Accept": "text/html,application/json,*/*", "Accept-Language": "en-IN,en;q=0.9"}
S = requests.Session(**_IMP); S.headers.update(H)


def page_props(url):
    for w in (0, 8):
        time.sleep(w)
        try:
            r = S.get(url, timeout=40)
            if r.status_code == 404: return None
            if r.status_code != 200: continue
            m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', r.text, re.S)
            if m: return json.loads(m.group(1))["props"]["pageProps"]
        except Exception:
            pass
    return None


def txt(s):
    s = re.sub(r"<br\s*/?>", " ", s or "")
    s = _h.unescape(re.sub(r"<[^>]+>", " ", s))
    return re.sub(r"\s+", " ", s.replace("\xa0", " ")).strip()


def sections(h):
    """ipoStrapiContent HTML -> [{h, rows:[[cell,...]], text:[line,...]}] (plain text only, so the site never renders raw HTML)."""
    out = []
    parts = re.split(r"<h2[^>]*>(.*?)</h2>", h or "", flags=re.S | re.I)
    for i in range(1, len(parts), 2):
        title, body = txt(parts[i]), parts[i + 1]
        rows = []
        for t in re.findall(r"<table.*?</table>", body, re.S | re.I):
            for tr in re.findall(r"<tr.*?</tr>", t, re.S | re.I):
                c = [txt(x) for x in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, re.S | re.I)]
                if any(c): rows.append(c)
        rest = re.sub(r"<table.*?</table>", " ", body, flags=re.S | re.I)
        lines = [txt(x) for x in re.findall(r"<(?:p|li)[^>]*>(.*?)</(?:p|li)>", rest, re.S | re.I)]
        lines = [x for x in lines if x]
        if title and (rows or lines): out.append({"h": title, "rows": rows, "text": lines})
    return out


def build(pp):
    d = pp.get("ipoData") or {}
    ab = d.get("aboutCompany") or {}
    o = {"name": d.get("companyName"), "sector": d.get("sector"), "isin": d.get("isin"), "status": d.get("status"),
         "about": {"yr": ab.get("yearFounded"), "md": ab.get("managingDirector"), "t": ab.get("aboutCompany")},
         "pros": d.get("pros") or [], "cons": d.get("cons") or [],
         "fin": [{"t": f.get("title"), "y": f.get("yearly") or {}, "q": f.get("quarterly") or {}} for f in (d.get("financials") or [])],
         "cats": [{k: c.get(k) for k in ("categoryLabel", "categorySubText", "lotSize", "minBidQuantity", "minPrice", "maxPrice", "categoryDiscount")} for c in (d.get("categories") or [])],
         "allot": (d.get("allotmentDate") or "")[:10] or None, "list_date": (d.get("listingDate") or "")[:10] or None,
         "list_price": (d.get("listing") or {}).get("listingPrice"), "issue_price": d.get("issuePrice"),
         "rhp": d.get("documentUrl"), "rta": d.get("rtaLink"), "registrar": d.get("registrar"), "banner": d.get("bannerText"),
         "sec": sections(pp.get("ipoStrapiContent"))}
    return o


def main():
    os.makedirs(OUT, exist_ok=True)
    syms = sorted(f[:-5] for f in os.listdir("data/mkt/ipo_detail") if f.endswith(".json"))
    lst = page_props("https://groww.in/ipo") or {}
    slug = {}
    for k in ("openDataList", "closedDataList", "upcomingDataList"):
        for r in lst.get(k) or []:
            if r.get("symbol") and r.get("searchId"): slug.setdefault(r["symbol"], r["searchId"])
    print(f"Groww list: {len(slug)} IPOs, {len(syms)} wanted")
    ok = 0
    for s in syms:
        sl = slug.get(s)
        if not sl:
            try: nm = json.load(open(f"data/mkt/ipo_detail/{s}.json")).get("name") or ""
            except Exception: nm = ""
            b = re.sub(r"[^a-z0-9]+", "-", re.sub(r"\b(limited|ltd|pvt|private)\b\.?", "", nm, flags=re.I).lower()).strip("-")
            sl = b + "-ipo" if b else None
        if not sl: print("no slug", s); continue
        time.sleep(1.2)
        pp = page_props("https://groww.in/ipo/" + sl)
        if not pp or not pp.get("ipoData"): print("no page", s, sl); continue
        o = build(pp); o["symbol"] = s
        json.dump(o, open(f"{OUT}/{s}.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        ok += 1
    print(f"Groww IPO: {ok} of {len(syms)} saved")


if __name__ == "__main__":
    main()
