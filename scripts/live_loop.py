"""Live prices and live order flow in ONE run that stays on through market hours, because GitHub starts frequent jobs far too rarely.
Live prices every 5 minutes (branch 'live'), order flow every 15 minutes (branch 'of-live'). Each branch is replaced, so nothing piles up.
Stops at 15:46 IST, after MAX_MIN minutes, or at once when Groww refuses the login (no live data plan). FORCE=1 outside market hours: one round only."""
import datetime, os, shutil, subprocess, sys, time

IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30)); PY = sys.executable
T0 = time.time(); MAX = float(os.environ.get("MAX_MIN", "340")) * 60; FORCE = os.environ.get("FORCE") == "1"
PREV = "/tmp/prev_live.json"


def now(): return datetime.datetime.now(IST)
def mins(): n = now(); return n.hour * 60 + n.minute
def sh(a, **k): return subprocess.run(a, capture_output=True, text=True, **k)


def publish(branch, src):
    """replace the whole branch with the files in src, without touching the checked-out files"""
    if os.environ.get("NO_GIT") == "1": print("NO_GIT", branch, sorted(os.listdir(src))[:5]); return
    e = {**os.environ, "GIT_INDEX_FILE": f"/tmp/ix_{branch}"}
    for k in ("AUTHOR", "COMMITTER"): e[f"GIT_{k}_NAME"] = "github-actions"; e[f"GIT_{k}_EMAIL"] = "actions@github.com"
    if os.path.exists(e["GIT_INDEX_FILE"]): os.remove(e["GIT_INDEX_FILE"])
    a = sh(["git", f"--work-tree={src}", "add", "-A", "-f", "."], env=e, cwd=src_root()); tree = sh(["git", "write-tree"], env=e).stdout.strip()
    if a.returncode or not tree: print("publish failed:", a.stderr[:200]); return
    c = sh(["git", "commit-tree", tree, "-m", f"{branch} {datetime.datetime.now(datetime.timezone.utc):%H:%M}"], env=e).stdout.strip()
    r = sh(["git", "push", "-q", "-f", "origin", f"{c}:refs/heads/{branch}"]); print(f"{now():%H:%M} {branch}", "saved" if r.returncode == 0 else r.stderr[:200], flush=True)


def src_root(): return sh(["git", "rev-parse", "--show-toplevel"]).stdout.strip()


def script(name, out, log):
    p = f"{out}/{log}"
    if os.path.exists(p): os.remove(p)
    try: r = subprocess.run([PY, f"scripts/{name}.py"], env={**os.environ, "OUT": out, "LIVE_FORCE": "1" if FORCE else "0"}, timeout=480)
    except subprocess.TimeoutExpired: print(name, "took too long"); return ""
    t = open(p).read() if os.path.exists(p) else ""
    return "NOLOGIN" if "login FAILED" in t else "ok" if r.returncode == 0 and t else ""


def main():
    open_, close = 9 * 60 + 10, 15 * 60 + 46
    if not FORCE and (now().weekday() > 4 or mins() >= close): print("outside market hours, nothing to do"); return
    r = sh(["git", "fetch", "--depth=1", "origin", "live"]); t = sh(["git", "show", "FETCH_HEAD:live.json"]).stdout if r.returncode == 0 else ""
    open(PREV, "w").write(t or "{}")
    while not FORCE and mins() < open_: time.sleep(20)
    last_of = 0
    while True:
        t0 = time.time()
        a = script("fetch_live", "/tmp/live_out", "live_log.txt")
        if a:
            if os.path.exists("/tmp/live_out/live.json"): shutil.copy("/tmp/live_out/live.json", PREV)
            elif len(open(PREV).read()) > 5: shutil.copy(PREV, "/tmp/live_out/live.json")
            publish("live", "/tmp/live_out")
        if a == "NOLOGIN": print("::warning::Groww did not accept the login, so there are no live prices. Renew the Groww API plan, then run this again."); return
        if time.time() - last_of >= 14 * 60 and (FORCE or mins() >= 9 * 60 + 25):
            last_of = time.time(); b = script("fetch_orderflow_live", "/tmp/of_out", "of_log.txt")
            if b == "ok" and os.path.exists("/tmp/of_out/of.json"): publish("of-live", "/tmp/of_out")
        if FORCE or mins() >= close or time.time() - T0 > MAX: print("finished"); return
        time.sleep(max(5, 300 - (time.time() - t0)))


main()
