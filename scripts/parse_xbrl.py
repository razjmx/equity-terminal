"""Reads one NSE results XBRL file (Ind-AS taxonomy) and returns the figures for the 3-month quarter as a dict, amounts in Rs lakh.
Works on element names only (prefix and context ids are ignored), so it copes with the old results files and the integrated-filing files.
The quarter is the context with no dimensions whose period is about three months long and ends last; segment and cumulative contexts are skipped."""
import re
import datetime as dt
import xml.etree.ElementTree as ET

LAKH = 1e5


def _local(tag):
    return tag.rsplit("}", 1)[-1] if "}" in tag else tag.rsplit(":", 1)[-1]


def _date(s):
    try: return dt.datetime.strptime((s or "").strip()[:10], "%Y-%m-%d").date()
    except Exception: return None


def contexts(root):
    """id -> (start, end, has_dimensions)"""
    out = {}
    for el in root.iter():
        if _local(el.tag) != "context": continue
        cid = el.get("id"); st = en = None; dim = False
        for c in el.iter():
            n = _local(c.tag)
            if n == "startDate": st = _date(c.text)
            elif n == "endDate": en = _date(c.text)
            elif n in ("segment", "scenario") and len(list(c)) > 0: dim = True
            elif n in ("explicitMember", "typedMember"): dim = True
        if cid: out[cid] = (st, en, dim)
    return out


def pick_quarter(ctx, want_end=None, annual=False):
    """ids of the 3-month (annual: 12-month), dimension-free contexts that end on the period end (want_end if given, else the latest such end)"""
    lo, hi = (350, 380) if annual else (80, 100)
    q = {i: v for i, v in ctx.items() if v[0] and v[1] and not v[2] and lo <= (v[1] - v[0]).days <= hi}
    if not q: return set(), None
    ends = sorted({v[1] for v in q.values()})
    end = None
    if want_end:
        w = _date(want_end)
        for e in ends:
            if w and abs((e - w).days) <= 3: end = e
    if end is None: end = ends[-1]
    return {i for i, v in q.items() if v[1] == end}, end


def facts(root, ids):
    f = {}
    for el in root.iter():
        r = el.get("contextRef")
        if r is None or r not in ids: continue
        if el.get("{http://www.w3.org/2001/XMLSchema-instance}nil") == "true": continue
        t = (el.text or "").strip()
        if not t or not re.match(r"^-?[\d.]+(?:[eE][-+]?\d+)?$", t): continue
        n = _local(el.tag)
        if n not in f: f[n] = float(t)
    return f


def _first(f, *names):
    for n in names:
        if n in f: return f[n]
    return None


def _lk(v): return None if v is None else round(v / LAKH, 2)


def nature(root):
    """'consolidated' or 'standalone' as the company states it inside the file, or None"""
    for el in root.iter():
        if _local(el.tag) == "NatureOfReportStandaloneConsolidated":
            t = (el.text or "").strip().lower()
            if t.startswith("cons"): return "consolidated"
            if t.startswith("stand"): return "standalone"
    return None


def _build(root, ids, end, annual):
    f = facts(root, ids)
    bank = "InterestEarned" in f
    rev = _first(f, "InterestEarned") if bank else _first(f, "RevenueFromOperations", "RevenueFromOperationsOthers")
    oth = _first(f, "OtherIncome")
    inc = _first(f, "Income")
    if inc is None and rev is not None: inc = rev + (oth or 0)
    exp = _first(f, "Expenses")
    fin = _first(f, "InterestExpended") if bank else _first(f, "FinanceCosts")
    dep = _first(f, "DepreciationDepletionAndAmortisationExpense", "DepreciationAndAmortisationExpense")
    cogs_parts = [f.get(k) for k in ("CostOfMaterialsConsumed", "PurchasesOfStockInTrade", "ChangesInInventoriesOfFinishedGoodsWorkInProgressAndStockInTrade")]
    cogs = sum(x for x in cogs_parts if x is not None) if any(x is not None for x in cogs_parts) else None
    emp = _first(f, "EmployeeBenefitExpense")
    oexp = _first(f, "OtherExpenses")
    exc = _first(f, "ExceptionalItemsBeforeTax")
    pbt = _first(f, "ProfitBeforeTax")
    tax = _first(f, "TaxExpense")
    pat = _first(f, "ProfitLossForPeriod", "ProfitLossForThePeriod")
    own = _first(f, "ProfitOrLossAttributableToOwnersOfParent")
    eps = _first(f, "DilutedEarningsLossPerShareFromContinuingAndDiscontinuedOperations", "BasicEarningsLossPerShareFromContinuingAndDiscontinuedOperations",
                 "DilutedEarningsLossPerShareFromContinuingOperations", "BasicEarningsLossPerShareFromContinuingOperations")
    out = {"d": end.isoformat(), "kind": "bank" if bank else "std", "rev": _lk(rev), "oth": _lk(oth), "inc": _lk(inc), "exp": _lk(exp), "fin": _lk(fin), "dep": _lk(dep),
           "cogs": _lk(cogs), "emp": _lk(emp), "oexp": _lk(oexp), "exc": _lk(exc), "pbt": _lk(pbt), "tax": _lk(tax), "pat": _lk(pat), "own": _lk(own),
           "eps": None if eps is None else round(eps, 2)}
    if bank:
        out["nii"] = _lk(rev - fin) if rev is not None and fin is not None else None
        out["opx"] = _lk(_first(f, "OperatingExpenses"))
        out["prov"] = _lk(_first(f, "ProvisionsOtherThanTaxAndContingencies", "Provisions"))
    elif rev is not None and exp is not None and fin is not None and dep is not None:
        # EBITDA before other income: revenue less all operating costs (total expenses without finance costs and depreciation)
        out["ebitda"] = _lk(rev - (exp - fin - dep))
    out = {k: v for k, v in out.items() if v is not None}
    if annual: out["nature"] = nature(root)
    return out if (out.get("pbt") is not None or out.get("pat") is not None or out.get("inc") is not None) else None




KEYS = {"ProfitBeforeTax", "ProfitLossForPeriod", "ProfitLossForThePeriod", "RevenueFromOperations", "RevenueFromOperationsOthers", "Income", "InterestEarned", "Expenses"}


def pick_by_facts(root, ctx, want_end=None, lo=300, hi=420):
    """fallback for annual files: the 12-month contexts that actually hold the profit and loss figures, even if they carry a dimension; the latest period end wins"""
    score = {}
    for el in root.iter():
        r = el.get("contextRef")
        if r is None or r not in ctx or _local(el.tag) not in KEYS: continue
        st, en, dim = ctx[r]
        if st and en and lo <= (en - st).days <= hi: score[r] = score.get(r, 0) + 1
    if not score: return set(), None
    ends = sorted({ctx[r][1] for r in score}); end = ends[-1]
    if want_end:
        w = _date(want_end)
        for e in ends:
            if w and abs((e - w).days) <= 3: end = e
    free = {r for r in score if ctx[r][1] == end and not ctx[r][2]}
    return (free or {r for r in score if ctx[r][1] == end}), end


def parse(xml_bytes, want_end=None, annual=False):
    root = ET.fromstring(xml_bytes)
    ctx = contexts(root)
    ids, end = pick_quarter(ctx, want_end, annual)
    out = _build(root, ids, end, annual) if ids else None
    if out is None and not annual and want_end:
        # filings from about 2019 to early 2022 point their figures at a period called "OneD" (the quarter itself; "FourD" is the year to date)
        # that the file never defines, so there is no period to match: read the figures of "OneD" and take the date from the listing
        e = _date(want_end)
        if e and "OneD" not in ctx: out = _build(root, {"OneD"}, e, annual)
    if out is None and annual:
        ids2, end2 = pick_by_facts(root, ctx, want_end)
        if ids2: out = _build(root, ids2, end2, annual)
    return out


MONEY = ("rev", "oth", "inc", "exp", "fin", "dep", "cogs", "emp", "oexp", "exc", "pbt", "tax", "pat", "own", "nii", "opx", "prov", "ebitda")


def _near(a, b): return a is not None and b is not None and abs(a - b) <= max(0.01 * abs(b), 1)


def parse_from_ytd(xml_bytes, want_end, stored, total):
    """for a file that gives only the half year, nine months or full year: the quarter = that figure less the quarters before it.
    stored = {date: quarter} already read for this company; total = NSE's own summary of the quarter. Kept only when income and profit both equal that summary
    within 1%. A line missing in any of the quarters is left out, never guessed. EPS is NSE's summary figure, because a split in between would spoil a subtraction."""
    root = ET.fromstring(xml_bytes); ctx = contexts(root); e = _date(want_end)
    if not e or not total: return None
    for cid, (st, en, dim) in ctx.items():
        if dim or not st or not en or abs((en - e).days) > 3: continue
        n = round((en - st).days / 91.3)
        if n not in (2, 3, 4) or abs((en - st).days - n * 91.3) > 6: continue
        y = _build(root, {cid}, e, False)
        if not y: continue
        prev = []
        for i in range(1, n):
            m = e.month - 3 * i; yr = e.year + (m - 1) // 12; m = (m - 1) % 12 + 1
            prev.append(next((q for d, q in stored.items() if d[:7] == f"{yr}-{m:02d}"), None))
        if None in prev or any(q.get("kind") != y.get("kind") for q in prev): continue
        o = {"d": want_end, "kind": y["kind"]}
        for k in MONEY:
            if k in y and all(q.get(k) is not None for q in prev): o[k] = round(y[k] - sum(q[k] for q in prev), 2)
        if not (_near(o.get("inc"), total.get("inc")) and _near(o.get("pat"), total.get("pat"))): continue
        if total.get("eps") is not None: o["eps"] = total["eps"]
        o["ytd"] = 1                      # worked out, not filed as a quarter
        return o
    return None


def parse_by_total(xml_bytes, want_end, total):
    """last resort for a file whose periods are written wrongly: try every period in it and keep the one whose profit AND income equal NSE's own summary of the
    same results (total = {"inc", "pbt", "pat"} in Rs lakh, within 1%). A file typed in lakh or crore instead of rupees is scaled the same way. None if nothing fits."""
    root = ET.fromstring(xml_bytes); e = _date(want_end); seen = {}
    for el in root.iter():
        r = el.get("contextRef")
        if r is not None and _local(el.tag) in KEYS: seen[r] = seen.get(r, 0) + 1
    near = lambda a, b: a is not None and b is not None and abs(a - b) <= max(0.01 * abs(b), 0.6)
    money = ("rev", "oth", "inc", "exp", "fin", "dep", "cogs", "emp", "oexp", "exc", "pbt", "tax", "pat", "own", "nii", "opx", "prov", "ebitda")
    for r in sorted(seen, key=lambda k: -seen[k]):
        o = _build(root, {r}, e, False)
        if not o: continue
        for k in (1, 1e5, 1e7, 1e3, 1e6):
            z = {a: (v * k if a in money else v) for a, v in o.items()}
            if near(z.get("inc"), total.get("inc")) and total.get("inc") and (near(z.get("pbt"), total.get("pbt")) or near(z.get("pat"), total.get("pat"))):
                return {a: (round(v, 2) if a in money else v) for a, v in z.items()}
    return None


def diagnose(xml_bytes):
    """a few lines saying why a file gave nothing: its contexts and where the profit and loss facts sit"""
    root = ET.fromstring(xml_bytes); ctx = contexts(root); lines = []
    ds = sorted(((v[1] - v[0]).days if v[0] and v[1] else -1, k, v) for k, v in ctx.items())
    lines.append(f"{len(ctx)} contexts; durations (days) {sorted({d for d, _, _ in ds})[:14]}")
    for d, k, v in ds[-6:]: lines.append(f"  ctx {k}: {v[0]} to {v[1]} ({d} d) dims={v[2]}")
    seen = {}
    for el in root.iter():
        n = _local(el.tag)
        if re.search(r"Revenue|ProfitLoss|ProfitBefore|TaxExpense|EarningsLossPerShare|^Income$|^Expenses$|InterestEarned", n) and el.get("contextRef") and n not in seen and len(seen) < 14:
            seen[n] = f"{el.get('contextRef')}={(el.text or '').strip()[:18]}"
    lines.append("  key facts: " + "; ".join(f"{k} [{v}]" for k, v in seen.items()))
    return lines


if __name__ == "__main__":
    import sys, json
    print(json.dumps(parse(open(sys.argv[1], "rb").read()), indent=1))
