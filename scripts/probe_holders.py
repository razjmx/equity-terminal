"""Probe: do NSE shareholding filings name individual holders (funds above 1%)? Writes data/probe/holders_probe.txt.
Usage: python scripts/probe_holders.py [SYMBOL ...]   (default VOEPL TCS HDFCBANK)"""
import json, os, sys, re, time, xml.etree.ElementTree as ET
try:
    from curl_cffi import requests; IMP = {"impersonate": "chrome124"}
except Exception:
    import requests; IMP = {}
syms = sys.argv[1:] or ["VOEPL", "TCS", "HDFCBANK"]
s = requests.Session(**IMP)
s.headers.update({"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "Referer": "https://www.nseindia.com/"})
for u in ("https://www.nseindia.com/",): 
    try: s.get(u, timeout=25)
    except Exception: pass
out = []
def w(x): print(x, flush=True); out.append(x)
for sym in syms:
    try: q = json.load(open(f"data/shareholding/{sym}.json"))["quarters"]
    except Exception as e: w(f"== {sym}: no file ({e!r})"); continue
    for qq in q[-2:]:
        url = qq.get("xbrl"); w(f"== {sym} {qq['date']} {url}")
        if not url: continue
        try: r = s.get(url, timeout=40, headers={"Accept": "*/*"})
        except Exception as e: w(f"  fetch error {e!r}"); continue
        w(f"  HTTP {r.status_code}, {len(r.content)} bytes")
        if r.status_code != 200: continue
        root = ET.fromstring(r.content)
        names = {}
        for f in root.iter():
            t = f.tag.split("}")[-1]; v = (f.text or "").strip()
            if v: names.setdefault(t, []).append(v)
        keys = [k for k in names if re.search(r"name|holder|pan", k, re.I)]
        w("  element names with 'name/holder/pan': " + ", ".join(f"{k}({len(names[k])})" for k in keys))
        for k in keys[:6]: w(f"    {k}: " + " | ".join(names[k][:25]))
        axes = {}
        for c in root.iter():
            if c.tag.endswith("}context"):
                for m in c.iter():
                    if m.tag.endswith("explicitMember") or m.tag.endswith("typedMember"):
                        axes.setdefault(m.get("dimension", "").split(":")[-1], set()).add((m.text or "".join(m.itertext())).strip().split(":")[-1])
        for a, v in axes.items(): w(f"  axis {a}: {len(v)} values, e.g. {sorted(v)[:8]}")
        time.sleep(0.5)
os.makedirs("data/probe", exist_ok=True); open("data/probe/holders_probe.txt", "w").write("\n".join(out))
