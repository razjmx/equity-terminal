"""Keeps the repository small: many small data files are stored together, one combined file per stock.

The data scripts still read and write their own small files (data/metrics/TCS.json and so on). Those folders are not saved on GitHub (see .gitignore):
    python scripts/pack.py unpack     before the scripts: combined files -> small files
    python scripts/pack.py pack       after the scripts : small files -> combined files
jobs.py does both. The website reads the combined files directly: packPath() in app.js must list the same folders.

    data/stock/TCS.json   figures that change every day      metrics, ratios, risk, dcf, fin, realty, quant, delivery
    data/co/TCS.json      company filings, change rarely     statements, nsefin*, shareholding, holders
    data/bars/TCS.json    order flow bars                    orderflow, orderflow_tf, intraday
    data/raw/NN.json      Yahoo statements, scripts only     fundamentals (about 100 stocks a file)
    data/mf/rollp, newsp  mutual funds, 100 files each       roll, news (by the last two digits of the scheme code)

pack stops, and changes nothing, if unpack was not run first or if files would be lost."""
import json, os, sys, zlib

# group: (output folder, [(name inside the combined file, folder, ending)], how files are grouped)
GROUPS = {
    "stock": ("data/stock", [(k, f"data/{k}", ".json") for k in ("metrics", "ratios", "risk", "dcf", "fin", "realty", "quant", "delivery")], "sym"),
    "co": ("data/co", [(k, f"data/{k}", ".json") for k in ("statements", "nsefin", "nsefin_h", "nsefin_x", "nsefin_a", "shareholding", "holders")], "sym"),
    "bars": ("data/bars", [("orderflow", "data/orderflow", ".json"), ("orderflow_tf", "data/orderflow", ".tf.json"), ("intraday", "data/quant/intraday", ".json")], "sym"),
    "raw": ("data/raw", [("fundamentals", "data/fundamentals", ".json")], "hash"),
    "roll": ("data/mf/rollp", [("roll", "data/mf/roll", ".json")], "code"),
    "mfnews": ("data/mf/newsp", [("news", "data/mf/news", ".json")], "code"),
}
UNDERSCORE = {"nsefin", "nsefin_h", "nsefin_x", "nsefin_a"}        # these folders write M&M as M_M
STATE = ".pack_state"                                              # not saved on GitHub: how many small files each folder had after unpack
NRAW = 27


def dump(o): return json.dumps(o, separators=(",", ":"), ensure_ascii=False)


def stems(folder, end):
    """names of the per-stock (or per-fund) files in a folder. Files that start with a small letter or _ belong to the whole market and stay as they are"""
    if not os.path.isdir(folder): return []
    other = ".tf.json" if end == ".json" else None
    return sorted(f[:-len(end)] for f in os.listdir(folder) if f.endswith(end) and not (other and f.endswith(other)) and not (f[0].islower() or f[0] == "_"))


def out_key(name, stem, how):
    if how == "sym": return stem.replace("_", "&") if name in UNDERSCORE else stem
    if how == "code": return stem[-2:].zfill(2)
    return f"{zlib.crc32(stem.encode()) % NRAW:02d}"


def write(path, text):
    try:
        with open(path, encoding="utf-8") as f:
            if f.read() == text: return 0
    except FileNotFoundError: pass
    with open(path, "w", encoding="utf-8") as f: f.write(text)
    return 1


def unpack(groups):
    st = json.load(open(STATE)) if os.path.exists(STATE) else {}
    for g in groups:
        out, parts, how = GROUPS[g]; n = {}
        for _, folder, _e in parts: os.makedirs(folder, exist_ok=True)
        for f in sorted(os.listdir(out)) if os.path.isdir(out) else []:
            if not f.endswith(".json"): continue
            j = json.load(open(f"{out}/{f}", encoding="utf-8")); key = f[:-5]
            for name, folder, end in parts:
                if name not in j: continue
                items = {(key.replace("&", "_") if name in UNDERSCORE else key): j[name]} if how == "sym" else j[name]
                for stem, v in items.items():
                    with open(f"{folder}/{stem}{end}", "w", encoding="utf-8") as h: h.write(dump(v))
                    n[name] = n.get(name, 0) + 1
        st[g] = n; print(f"unpacked {g}: {n}")
    json.dump(st, open(STATE, "w"))


def pack(groups, first=False):
    st = json.load(open(STATE)) if os.path.exists(STATE) else {}; bad = []
    for g in groups:
        if g not in st and not first: bad.append(f"{g}: unpack was not run"); continue
        out, parts, how = GROUPS[g]; books = {}; n = {}; broken = 0
        for name, folder, end in parts:
            S = stems(folder, end); n[name] = len(S); had = st.get(g, {}).get(name, 0)
            if len(S) < had * .98 - 2: bad.append(f"{g}/{name}: {had} files before, {len(S)} now")
            for s in S:
                try: v = json.loads(open(f"{folder}/{s}{end}", encoding="utf-8").read(), parse_constant=lambda _: None)      # NaN would make the whole file unreadable in a browser
                except ValueError: v = None
                k = out_key(name, s, how)
                if v is None:                                       # half-written file: keep the version saved before
                    try: v = json.load(open(f"{out}/{k}.json", encoding="utf-8"))[name]; v = v if how == "sym" else v[s]
                    except Exception: v = None
                    broken += 1
                    if v is None: continue
                b = books.setdefault(k, {})
                if how == "sym": b[name] = v
                else: b.setdefault(name, {})[s] = v
        if any(x.startswith(g) for x in bad): continue
        os.makedirs(out, exist_ok=True); ch = sum(write(f"{out}/{k}.json", dump(b)) for k, b in books.items())
        for f in os.listdir(out):
            if f.endswith(".json") and f[:-5] not in books: os.remove(f"{out}/{f}")
        print(f"packed {g}: {n} -> {len(books)} files, {ch} changed" + (f", {broken} unreadable small files" if broken else ""))
    if bad: print("NOT PACKED:", *bad, sep="\n  "); return 1
    return 0


if __name__ == "__main__":
    a = sys.argv[1:]; gs = [x for x in a[1:] if x in GROUPS] or list(GROUPS)
    if not a or a[0] not in ("unpack", "pack"): sys.exit("use: pack.py unpack|pack [group ...]")
    sys.exit(pack(gs, "--first" in a) if a[0] == "pack" else unpack(gs))
