"""Probe 2: for each named shareholder in the latest filing, print its category and the numbers filed against it.
Writes data/probe/holders_probe.txt.   Usage: python scripts/probe_holders.py [SYMBOL ...]"""
import json, os, sys, xml.etree.ElementTree as ET
try:
    from curl_cffi import requests; IMP = {"impersonate": "chrome124"}
except Exception:
    import requests; IMP = {}
syms = sys.argv[1:] or ["VOEPL", "HDFCBANK"]
s = requests.Session(**IMP)
s.headers.update({"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "Referer": "https://www.nseindia.com/"})
try: s.get("https://www.nseindia.com/", timeout=25)
except Exception: pass
out = []
def w(x): print(x, flush=True); out.append(x)
T = lambda e: e.tag.split("}")[-1]
for sym in syms:
    q = json.load(open(f"data/shareholding/{sym}.json"))["quarters"]
    for qq in q[-1:]:
        w(f"== {sym} {qq['date']}")
        root = ET.fromstring(s.get(qq["xbrl"], timeout=40, headers={"Accept": "*/*"}).content)
        ctx = {}
        for c in root.iter():
            if T(c) == "context":
                ctx[c.get("id")] = {T(m).replace("Member", "") + ":" + m.get("dimension", "").split(":")[-1][:40]: (m.text or "").strip().split(":")[-1] for m in c.iter() if T(m) in ("explicitMember",)}
        byctx = {}
        for f in root.iter():
            r = f.get("contextRef")
            if r and (f.text or "").strip(): byctx.setdefault(r, []).append((T(f), f.text.strip()))
        n = 0
        for r, facts in byctx.items():
            d = dict(facts)
            if "NameOfTheShareholder" in d:
                n += 1
                if n <= 25:
                    w(f"-- {d['NameOfTheShareholder']} | ctx {r} | {list(ctx.get(r, {}).values())}")
                    for k, v in facts:
                        if k != "NameOfTheShareholder": w(f"     {k} = {v[:60]}")
        w(f"   named holders in filing: {n}")
os.makedirs("data/probe", exist_ok=True); open("data/probe/holders_probe.txt", "w").write("\n".join(out))
