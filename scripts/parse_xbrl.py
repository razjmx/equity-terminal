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


def parse(xml_bytes, want_end=None, annual=False):
    root = ET.fromstring(xml_bytes)
    ctx = contexts(root)
    ids, end = pick_quarter(ctx, want_end, annual)
    if not ids: return None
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


if __name__ == "__main__":
    import sys, json
    print(json.dumps(parse(open(sys.argv[1], "rb").read()), indent=1))
