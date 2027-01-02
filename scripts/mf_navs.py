"""Every daily NAV of every fund for the last 10 years, for pages that need the exact NAV of one old day (X-Ray, tab "Date").
Called by fetch_mf.py in its full run, with the same cleaned history the returns are computed from.
Writes data/mf/nav/<year>q<quarter>_<last digit of the scheme code>.json = {"d": [days since 2000-01-01], "s": {code: [NAV on each of those days, 0 = none]}}
Only finished quarters are saved (the running one is daily in c_<n>.json), so a file is written once and then stays as it is.
A fund that could not be read this time, or has closed since, keeps the NAVs saved before."""
import datetime as dt, json, os

EPOCH = dt.date(2000, 1, 1); YEARS = 10


def qstart(d): return dt.date(d.year, (d.month - 1) // 3 * 3 + 1, 1)


class Navs:
    def __init__(self, out, log, today=None):
        self.dir = f"{out}/nav"; self.log = log; self.q = {}
        t = today or dt.datetime.now(dt.timezone.utc).date()
        self.end = qstart(t); self.start = qstart(dt.date(t.year - YEARS, t.month, 1))

    def add(self, code, pts):
        for d, v in pts:
            if self.start <= d < self.end and v and v > 0:
                self.q.setdefault((d.year, (d.month + 2) // 3, str(code)[-1]), {}).setdefault(str(code), {})[(d - EPOCH).days] = round(v, 4) if v >= 1 else round(v, 6)

    def save(self):
        os.makedirs(self.dir, exist_ok=True); wrote = same = size = 0
        for (y, q, b), S in sorted(self.q.items()):
            path = f"{self.dir}/{y}q{q}_{b}.json"; old = None
            try:
                old = open(path, encoding="utf-8").read(); j = json.loads(old)
                for c, V in j["s"].items():
                    if c not in S: S[c] = {d: v for d, v in zip(j["d"], V) if v}
            except FileNotFoundError: pass
            except Exception as e: self.log.append(f"daily NAVs, old file {path} not readable, written again: {e!r}"[:160])
            D = sorted({d for V in S.values() for d in V})
            text = json.dumps({"d": D, "s": {c: [S[c].get(d, 0) for d in D] for c in sorted(S)}}, separators=(",", ":"))
            size += len(text)
            if text == old: same += 1; continue
            with open(path + ".tmp", "w", encoding="utf-8") as f: f.write(text)
            os.replace(path + ".tmp", path); wrote += 1
        self.log.append(f"daily NAVs of finished quarters since {self.start}: {wrote} files written, {same} unchanged, {size // 1000000} MB")
