"""Month-by-month record of what every fund holds, for the Fund Buys & Sells page.
Reads the holdings saved by fetch_groww_mf.py (data/mf/g/*.json, latest month only) and files them under their own month:
  data/mf/hold/<YYYY-MM>.json   {asof, stocks: [[key, name, sector, NSE symbol, size, price, 1 if the price is worked out]], funds: {code: {n: shares, cut, h: [stock no., value Rs Cr, % of fund, ...]}}}
  data/mf/hold/list.json        months saved, newest first
Run it BEFORE the fetch (keeps the month about to be overwritten) and again AFTER it.
Shares are not published on the source page, so the page works them out: value / month-end price. Prices come from data/prices, which are adjusted for splits and
bonuses, and are filled in again for every saved month on each run, so an old month stays comparable. A share without a price file gets its price change from the
funds themselves: most funds do not touch a share in a month, so the commonest change in value is the change in price."""
import bisect, csv, datetime as dt, glob, json, math, os, re, statistics

G, OUT = "data/mf/g", "data/mf/hold"
KEEP = 24                                   # months
SHARE = re.compile(r"^(Equity|Foreign - Equity|ADS/ADR|GDR/GDS|Real Estate Investment Trusts|Infrastructure Investment Trust)$", re.I)
ALIAS = {"skf-india-industrial-ltd": "SKFINDUS", "zomato-ltd": "ETERNAL", "tata-motors-ltd": "TMPV", "tata-motors-ltd-22": "TMCV", "shriram-transport-finance-company-ltd": "SHRIRAMFIN", "ge-td-india-ltd": "GVT&D", "jindal-steel-power-ltd": "JINDALSTEL", "adani-transmission-ltd": "ADANIENSOL",
         "aster-dm-healthcare-ltd": "ASTERDM", "kalpataru-power-transmission-ltd": "KPIL", "lt-finance-holdings-ltd": "LTF", "ajanta-pharma-ltd": "AJANTPHARM", "iifl-wealth-management-ltd-1568865430949": "360ONE",
         "dewan-housing-finance-corporation-ltd": "PIRAMALFIN", "kpr-mill-ltd": "KPRMILL", "sbi-cards-payment-services-ltd": "SBICARD", "kirloskar-oil-engines-ltd": "KIRLOSENG",
         "icici-prudential-life-insurance-company-ltd": "ICICIPRULI", "ami-organics-ltd": "ACUTAAS", "hexaware-technologies-limited": "HEXT", "pvr-ltd": "PVRINOX", "larsen-toubro-infotech-ltd": "LTM",
         "hdb-financial-services-ltd": "HDBFS", "sagility-india-ltd": "SAGILITY", "affle-india-ltd": "AFFLE", "tata-capital-ltd": "TATACAP", "suven-pharmaceuticals-ltd": "COHANCE", "itd-cementation-india-ltd": "CEMPRO",
         "mahindra-cie-automotive-ltd": "CIEINDIA", "zensar-technologies-ltd": "ZENSARTECH", "adani-wilmar-ltd": "AWL", "gujarat-gas-ltd": "GUJGASLTD", "westlife-development-ltd": "WESTLIFE", "akzo-nobel-india-ltd": "JSWDULUX",
         "hatsun-agro-products-ltd": "HATSUN", "gmr-infrastructure-ltd": "GMRAIRPORT", "shriram-pistons-rings-ltd": "SHRIPISTON", "schloss-bangalore-ltd": "THELEELA", "aadhar-housing-finance-ltd": "AADHARHFC",
         "century-textiles-industries-ltd": "ABREL", "zinka-logistics-solutions-ltd": "BLACKBUCK", "sky-gold-ltd": "SKYGOLD", "welspun-india-ltd": "WELSPUNLIV", "inox-india-ltd": "INOXINDIA", "glenmark-life-sciences-ltd": "ALIVUS",
         "afcons-infrastructure-ltd": "AFCONS", "ingersollrand-india-ltd": "INGERRAND", "mazagon-dock-shipbuilders-ltd": "MAZDOCK", "chambal-fertilisers-chemicals-ltd": "CHAMBLFERT", "lg-balakrishnan-brothers-ltd": "LGBBROSLTD",
         "lodha-developers-ltd": "LODHA", "titagarh-wagons-ltd": "TITAGARH", "international-gemmological-institute-india-ltd": "IGIL", "amara-raja-batteries-ltd": "ARE&M", "nrb-bearings-ltd": "NRBBEARING", "phillips-carbon-black-ltd": "PCBL",
         "nbcc-india-ltd": "NBCC", "tips-industries-ltd": "TIPSMUSIC", "hbl-power-systems-ltd": "HBLENGINE", "fusion-micro-finance-ltd": "FUSION", "standard-glass-lining-technology-ltd": "SGLTL", "indiabulls-real-estate-ltd": "EMBDL", "sequent-scientific-ltd": "VIYASH", "swan-energy-ltd": "SWANCORP"}      # shares whose name on the source page is an old or a different one
LOG = []
NAME = {}        # NSE symbol -> the company's name today; the source page still shows some old ones


def nz(s):
    s = re.sub(r"\(.*?\)", " ", (s or "").lower()).replace("&", " and ").replace("'", "")
    return re.sub(r"[^a-z0-9]", "", re.sub(r"\b(ltd|limited|the|co|company|corporation|corp|inc)\b\.?", " ", s))


def key_of(h):
    if h.get("stock_search_id"): return h["stock_search_id"]
    n = h["company_name"].lower(); t = re.search(r"\(([a-z.]{1,6})\)\s*$", n)
    return "x-" + (t.group(1) if t else re.sub(r"[^a-z0-9]", "", re.sub(r"forgn\. eq|ads/adr|gdr/gds|\b(ltd|limited|the|co|company|corporation|corp|inc|eq|equity)\b", " ", n)))


def symbols():
    S = {}
    for f in ("universe_all", "universe", "universe_ext", "universe_sme"):
        try:
            for r in csv.DictReader(open(f"data/{f}.csv", encoding="utf-8")):
                if r.get("symbol") and r.get("company"): S.setdefault(nz(r["company"]), r["symbol"]); NAME.setdefault(r["symbol"], r["company"].strip())
        except Exception as e: LOG.append(f"{f}: {e!r}"[:120])
    return S


def sizes():
    """large, mid, small by rank of market value, the SEBI and AMFI rule"""
    try: L = sorted((x for x in json.load(open("data/peers.json"))["stocks"] if x.get("mc")), key=lambda x: -x["mc"])
    except Exception: return {}
    return {x["s"]: "L" if i < 100 else "M" if i < 250 else "S" for i, x in enumerate(L)}


_px = {}
def price(sym, asof):
    """last close on or before the month end, at most 10 days older"""
    if sym not in _px:
        d, c = [], []
        for f in (sym, sym.replace("&", "_")):
            if os.path.exists(f"data/prices/{f}.csv"):
                for q in csv.DictReader(open(f"data/prices/{f}.csv")):
                    try: v = float(q["Close"])
                    except Exception: continue
                    if v > 0: d.append(q["Date"][:10]); c.append(v)
                break
        _px[sym] = (d, c)
    d, c = _px[sym]; i = bisect.bisect_right(d, asof) - 1
    return c[i] if i >= 0 and (dt.date.fromisoformat(asof) - dt.date.fromisoformat(d[i])).days <= 10 else None


def commonest(r):
    """centre of the densest group of value changes, and the part of all funds in it"""
    r = sorted(r); best = (0, None)
    for i, x in enumerate(r):
        j = bisect.bisect_right(r, x * 1.006)
        if j - i > best[0]: best = (j - i, statistics.median(r[i:j]))
    return best[1], best[0] / len(r)


def main():
    os.makedirs(OUT, exist_ok=True); S = symbols(); Z = sizes(); M = {}
    for f in glob.glob(f"{OUT}/????-??.json"): M[os.path.basename(f)[:-5]] = json.load(open(f))
    seen = {}
    for f in sorted(glob.glob(f"{G}/*.json")):
        try: H = json.load(open(f)).get("hold") or []
        except Exception: continue
        if not H or not H[0].get("portfolio_date"): continue
        d = (dt.datetime.fromisoformat(H[0]["portfolio_date"][:19]) + dt.timedelta(hours=5.5)).date(); mo = f"{d:%Y-%m}"      # the source keeps India's midnight in UTC
        J = M.setdefault(mo, {"asof": d.isoformat(), "stocks": [], "funds": {}}); J["asof"] = max(J["asof"], d.isoformat())
        ix = J.setdefault("_ix", {s[0]: i for i, s in enumerate(J["stocks"])})
        unit = next((h["market_value"] / h["corpus_per"] for h in H if h.get("market_value") and (h.get("corpus_per") or 0) > .05), None)      # Rs Cr for each 1% of the fund
        if not unit: continue
        a = {}
        for h in H:
            w = h.get("corpus_per") or 0
            if w <= 0 or not SHARE.match(h.get("instrument_name") or ""): continue
            k = key_of(h); v = h.get("market_value") or w * unit; x = a.setdefault(k, [0, 0]); x[0] += v; x[1] += w
            if k not in ix:
                n = re.sub(r"\s*(Forgn\. Eq|ADS/ADR|GDR/GDS).*$|\s+EQ( NEW.*)?$|\s+Equity$", "", h["company_name"], flags=re.I).strip()
                sy = ALIAS.get(k) or S.get(nz(h["company_name"])); s = h.get("sector_name") or ""
                ix[k] = len(J["stocks"]); J["stocks"].append([k, n, s if s != "Unspecified" else "Others", sy or "", "", None, 0])
        if not a: continue
        full = sum(h.get("corpus_per") or 0 for h in H); cut = len(H) == 80 and full < 97
        J["funds"][os.path.basename(f)[:-5]] = {"cut": round(min(v for v, _ in a.values()), 4) if cut else 0, "h": [z for k, (v, w) in sorted(a.items(), key=lambda q: -q[1][0]) for z in (ix[k], round(v, 4), round(w, 3))]}
        seen[mo] = seen.get(mo, 0) + 1
    # the source gives some shares an id only from a later month: until then they are known by name. Put both under the id, or they would look sold out and bought new
    ids = {}
    for J in M.values():
        for x in J["stocks"]:
            if not x[0].startswith("x-"): ids.setdefault(nz(x[1]), x[0])
    for mo, J in M.items():
        at = {x[0]: i for i, x in enumerate(J["stocks"])}
        for i, x in enumerate(J["stocks"]):
            k = ids.get(nz(x[1])) if x[0].startswith("x-") else None
            if not k: continue
            j = at.get(k); LOG.append(f"{mo}: {x[1]} joined to its id {k}")
            if j is None: at[k] = i; x[0] = k; continue
            for F in J["funds"].values():
                h, m = F["h"], {}
                if i not in h[::3]: continue
                for q in range(0, len(h), 3): y = m.setdefault(j if h[q] == i else h[q], [0, 0]); y[0] += h[q + 1]; y[1] += h[q + 2]
                F["h"] = [z for n, (v, w) in sorted(m.items(), key=lambda t: -t[1][0]) for z in (n, round(v, 4), round(w, 3))]
    months = sorted(M)[-KEEP:]
    for mo in sorted(M)[:-KEEP]: os.remove(f"{OUT}/{mo}.json")
    prev = None
    for mo in months:
        J = M[mo]; J.pop("_ix", None)
        for s in J["stocks"]:
            s[3] = ALIAS.get(s[0]) or s[3] or S.get(nz(s[1])) or ""; s[1] = NAME.get(s[3], s[1]); s[4] = Z.get(s[3], ""); p = price(s[3], J["asof"]) if s[3] else None; s[5] = round(p, 3) if p else None; s[6] = 0
        val = {}      # stock -> {fund: value}
        for c, x in J["funds"].items():
            for i in range(0, len(x["h"]), 3): val.setdefault(J["stocks"][x["h"][i]][0], {})[c] = x["h"][i + 1]
        if prev:
            old = {s[0]: s for s in prev[0]["stocks"]}; fixed = []
            for s in J["stocks"]:
                o, a, b = old.get(s[0]), prev[1].get(s[0], {}), val.get(s[0], {}); r = [b[c] / a[c] for c in b if a.get(c, 0) > .05]
                if not o: continue
                if s[5] and o[5]:
                    if len(r) >= 10:
                        m, part = commonest(r)
                        if part >= .5 and abs(m / (s[5] / o[5]) - 1) > .03: fixed.append(f"{s[1]} ({s[3]}): prices say x{s[5] / o[5]:.3f}, {part:.0%} of funds say x{m:.3f}"); s[5] = round(o[5] * m, 3); s[6] = 1
                elif len(r) >= 5:
                    m, part = commonest(r)
                    if part >= .4: o[5] = o[5] or 100.0; o[6] = 1; s[5] = round(o[5] * m, 3); s[6] = 1
            if fixed: LOG.append(f"{mo}: price change taken from the funds for {len(fixed)}: " + "; ".join(fixed[:25]))
        prev = (J, val)
    for mo in months:
        J = M[mo]; json.dump(J, open(f"{OUT}/{mo}.json", "w"), separators=(",", ":"), ensure_ascii=False)
        no = [s for s in J["stocks"] if not s[5]]
        LOG.append(f"{mo}: {len(J['funds'])} funds ({seen.get(mo, 0)} read now), {len(J['stocks'])} shares, {len(no)} without a price, {sum(1 for x in J['funds'].values() if x['cut'])} funds saved with their 80 biggest holdings only")
    json.dump(months[::-1], open(f"{OUT}/list.json", "w"))
    open(f"{OUT}/log.txt", "w").write(f"{dt.datetime.now(dt.timezone.utc):%Y-%m-%d %H:%M} UTC\n" + "\n".join(LOG) + "\n"); print("\n".join(LOG))


if __name__ == "__main__": main()
