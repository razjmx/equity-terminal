"""Probe 3: where do the percentage and share numbers of named holders sit? Writes data/probe/holders_probe.txt."""
import json, os, sys, xml.etree.ElementTree as ET
try:
    from curl_cffi import requests; IMP = {"impersonate": "chrome124"}
except Exception:
    import requests; IMP = {}
sym = (sys.argv[1:] or ["VOEPL"])[0]
s = requests.Session(**IMP)
s.headers.update({"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "Referer": "https://www.nseindia.com/"})
try: s.get("https://www.nseindia.com/", timeout=25)
except Exception: pass
out = []
def w(x): print(x, flush=True); out.append(x)
T = lambda e: e.tag.split("}")[-1]
q = json.load(open(f"data/shareholding/{sym}.json"))["quarters"][-1]
root = ET.fromstring(s.get(q["xbrl"], timeout=40, headers={"Accept": "*/*"}).content)
ctx = {}
for c in root.iter():
    if T(c) == "context":
        ctx[c.get("id")] = [(T(m), m.get("dimension", "").split(":")[-1][-45:], "".join(m.itertext()).strip()[-60:]) for m in c.iter() if T(m).endswith("Member")]
w(f"== {sym} {q['date']}  contexts {len(ctx)}")
names = [f.get("contextRef") for f in root.iter() if T(f) == "NameOfTheShareholder"]
w("name contexts: " + ", ".join(names))
for r in names[:3]:
    w(f"  ctx {r}: {ctx.get(r)}")
facts = {}
for f in root.iter():
    r = f.get("contextRef")
    if r and (f.text or "").strip(): facts.setdefault(r, []).append((T(f), f.text.strip()[:40]))
shown = 0
for r, fs in facts.items():
    tags = [t for t, _ in fs]
    if any("Percentage" in t for t in tags) and any(k in r for k in ("Context15", "Context16", "Context17", "Context18")):
        w(f"-- ctx {r}  members {ctx.get(r)}")
        for t, v in fs: w(f"     {t} = {v}")
        shown += 1
        if shown >= 6: break
w("all context ids containing Context15: " + ", ".join(k for k in ctx if "Context15" in k))
os.makedirs("data/probe", exist_ok=True); open("data/probe/holders_probe.txt", "w").write("\n".join(out))
