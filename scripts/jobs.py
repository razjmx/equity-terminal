"""Runs the data scripts of one job in order, then saves once or twice instead of after every script.

    python scripts/jobs.py evening            all parts of the evening job
    python scripts/jobs.py evening quant      one part only
A script that fails does not stop the others: what worked is saved, and the run is then marked red with the names of the parts that failed.
data/jobs/<job>.json keeps the last result of every part (shown on the Data health page). NO_GIT=1 runs without saving to GitHub."""
import datetime, json, os, subprocess, sys, time

PY = sys.executable
SAVE = "save"
# part: list of (script and arguments, minutes allowed, settings). SAVE = commit what is ready so far
PRICES = [("fetch_prices", 60, {"MODE": "update"}), ("sync_prices", 10), ("compute_metrics", 15), ("compute_ratios", 15), ("compute_cash", 5), ("compute_dcf", 15), ("compute_risk", 15), ("compute_financials", 10),
          ("fetch_indices", 10), ("compute_market_health", 15), ("compute_peers", 10), ("compute_index_members", 10), ("stamp", 1)]
NEWS = [("fetch_news", 30)]
GLOBAL = [("fetch_global", 20)]
ORDERS = [("fetch_orders", 25)]
RESDOCS = [("fetch_result_docs", 20), ("build_results", 5)]           # Result scans page
MARKET = [("fetch_market_extra", 20), ("fetch_fii_deriv", 15), ("fetch_ipo_detail", 15), ("fetch_groww_ipo", 15), ("fetch_ipo_year", 20)]
JOBS = {
    "evening": [("prices", PRICES), ("rs", [("compute_rs", 10), ("compute_rs_series", 10), ("compute_scans", 10)]), SAVE,
                ("orderflow", [("fetch_orderflow", 45), ("fetch_delivery_history", 30), ("fetch_orderflow_tf", 30), ("fetch_nse_bhav", 15)]),
                ("canslim", [("compute_canslim", 15)]), ("indices", [("fetch_nse_indices", 20), ("fetch_index_constituents", 30)]), ("global", GLOBAL),
                ("quant", [("compute_quant", 30), ("compute_barra", 20), ("compute_statarb", 20), ("compute_meanrev", 20), ("fetch_intraday", 20)]),
                ("fii", [("compute_fii_flow", 10), ("backtest_orderflow", 25)]), ("news", NEWS)],
    "results": [("market", MARKET), ("orders", ORDERS), SAVE, ("results", [("fetch_nifty_results", 120), ("build_nifty_results", 10), ("fetch_nse_xbrl", 170, {"XBRL_BUDGET_MIN": "150"}), ("build_results", 5)]), ("resultdocs", RESDOCS)],
    "day": [("nfo", [("fetch_nfo", 20)]), ("global", GLOBAL), ("events", [("fetch_events", 20)]), ("market", MARKET), ("orders", ORDERS), ("resultdocs", RESDOCS), ("news", NEWS), ("fundnews", [("fetch_mf_news", 60, {"N": "2500"})])],
    "funds": [("navs", [("fetch_mf", 140), ("fetch_etf", 30), ("mf_insights", 20), ("amc_analysis", 10)])],
    "weekly-stocks": [("splits", [("fetch_corp_actions", 75, {"BUDGET_MIN": "60"})]), SAVE, ("statements", [("fetch_statements", 150)]), ("shareholding", [("fetch_shareholding", 120, {"ALL": "1"})])],
    "weekly-holders": [("holders", [("fetch_holders", 340)])],
    "weekly-annual": [("annual", [("fetch_nse_annual", 300, {"ANNUAL_BUDGET_MIN": "240"})])],
    "weekly-funds": [("costs", [("fetch_amfi_extra", 45)]), ("managers", [("mf_moves", 15), ("fetch_groww_mf", 60, {"N": "2500"}), ("mf_moves", 15)]), SAVE,
                     ("navs", [("fetch_mf", 140, {"MODE": "full"}), ("fetch_etf", 30), ("mf_insights", 20), ("amc_analysis", 10)])],
    # run by hand from the "Tools" workflow, one at a time
    "tools": [("metrics", [("compute_metrics", 20)]), ("dcf", [("compute_dcf", 20)]), ("risk", [("compute_risk", 20)]), ("realty", [("compute_realty", 20)]),
              ("prices-full-history", [("fetch_prices", 200, {"MODE": "full"})]), ("repair-prices", [("repair_prices", 20)]),
              ("fundamentals-new-stocks", [("fetch_fundamentals", 120, {"ONLY_NEW": "1"}), ("build_universe_all", 5)]), ("fundamentals-all", [("fetch_fundamentals", 120)]),
              ("industry", [("fetch_industry", 90)]), ("industry-new-stocks", [("fetch_industry", 90, {"ONLY_NEW": "1"})]),
              ("stock-lists", [("fetch_universe", 20), ("fetch_universe_ext", 20), ("build_universe_all", 5)]),
              ("older-results", [("fetch_nse_history", 335, {"HIST_BUDGET_MIN": "320"})]), ("older-deals", [("backfill_deals 6", 30)]), ("splits", [("fetch_corp_actions", 210)]),
              ("statements", [("fetch_statements", 300)]), ("shareholding", [("fetch_shareholding", 300, {"ALL": "1"})]), ("holders", [("fetch_holders", 340)]), ("ipo-history", [("ipo_history", 200)]), ("annual-results", [("fetch_nse_annual", 300, {"ANNUAL_BUDGET_MIN": "240"})])],
}
STOCKS = ["stock", "co", "bars", "raw"]
OWN = {"day": ["mfnews"], "funds": ["roll"], "weekly-funds": ["roll"]}                          # combined files a job may write (all others: STOCKS), so that it never puts back older data of another job
SLOW_OK = {"fetch_nse_annual", "fetch_nse_xbrl", "fetch_nse_history", "fetch_corp_actions"}       # stop by themselves and go on next time: a time limit is not a failure
WEEKEND = {"day": ["nfo"]}                                                                        # on Saturday "global" runs too, for Friday's US close


def utc(): return datetime.datetime.now(datetime.timezone.utc)


def stamp():
    last = open("data/prices/TCS.csv").read().strip().splitlines()[-1].split(",")[0]
    json.dump({"utc": utc().strftime("%Y-%m-%d %H:%M"), "price_date": last}, open("data/last_updated.json", "w"))


def run(step):
    cmd, mins, env = (step + ({},))[:3]
    print(f"::group::{cmd}", flush=True); t = time.time()
    try:
        if cmd == "stamp": stamp(); ok = True
        else:
            name, *args = cmd.split()
            ok = subprocess.run([PY, f"scripts/{name}.py", *args], env={**os.environ, **env}, timeout=mins * 60).returncode == 0
    except subprocess.TimeoutExpired: ok = name in SLOW_OK; print(f"stopped after {mins} minutes")
    except Exception as e: ok = False; print(repr(e))
    print("::endgroup::"); print(f"{'done  ' if ok else 'FAILED'} {cmd} ({(time.time() - t) / 60:.1f} min)", flush=True)
    return ok


def git(*a, quiet=False): return subprocess.run(["git", *a], stdout=subprocess.DEVNULL if quiet else None, stderr=subprocess.DEVNULL if quiet else None).returncode


def save(msg, own):
    """combine the small files, commit, push. Another job may have saved meanwhile: its files are taken in first; for the same file ours is newer"""
    ok = subprocess.run([PY, "scripts/pack.py", "pack", *own]).returncode == 0
    if os.environ.get("NO_GIT") == "1": print("NO_GIT: not saved to GitHub"); return ok
    git("config", "user.name", "github-actions"); git("config", "user.email", "actions@github.com")
    git("add", "-A", "data")
    if git("diff", "--cached", "--quiet") == 0: print("No changes"); return ok
    git("commit", "-q", "-m", msg)
    for i in range(6):
        if git("pull", "--rebase", "-X", "theirs", "-q") != 0: git("rebase", "--abort", quiet=True)
        elif git("push", "-q") == 0: print("Saved:", msg, flush=True); return ok
        time.sleep(5 * (i + 1))
    print("Could not save to GitHub"); return False


def main(job, only):
    own = OWN.get(job, STOCKS); parts = JOBS[job]; names = [p[0] for p in parts if p != SAVE]
    if only and only not in ("all", ""):
        if only not in names: print(f"{job} has no part called {only}: nothing to do"); return 0
        parts = [p for p in parts if p != SAVE and p[0] == only]
    elif job == "tools": print("choose one part:", ", ".join(names)); return 1
    elif os.environ.get("GITHUB_EVENT_NAME") == "schedule" and job in WEEKEND:
        ist = (utc() + datetime.timedelta(hours=5, minutes=30)).weekday()
        if ist > 4: parts = [p for p in parts if p[0] in WEEKEND[job] + (["global"] if ist == 5 else [])]
    syms = job != "evening" or only not in ("", "all", "prices") or run(("rename_symbols", 5))                # before the combined files are opened: it renames them
    if subprocess.run([PY, "scripts/pack.py", "unpack"]).returncode != 0: print("The combined files could not be read: stopped, nothing changed"); return 1
    os.makedirs("data/jobs", exist_ok=True); p = f"data/jobs/{job}.json"
    try: st = json.load(open(p))
    except Exception: st = {}
    st = {k: v for k, v in st.items() if k in names}; bad = [] if syms else ["rename_symbols"]; title = f"{job.replace('-', ' ').capitalize()} update"
    if only and only != "all": title += f": {only}"
    for part in parts:
        if part == SAVE:
            json.dump(st, open(p, "w"), indent=0)
            if not save(f"{title} (1) {utc():%F}", own): bad.append("save")
            continue
        n, steps = part; t = time.time(); f = [s[0] for s in steps if not run(s)]; bad += f
        st[n] = {"utc": f"{utc():%Y-%m-%d %H:%M}", "ok": not f, "min": round((time.time() - t) / 60, 1)} | ({"failed": f} if f else {})
    json.dump(st, open(p, "w"), indent=0)
    if not save(f"{title} {utc():%F}", own): bad.append("save")
    if bad: print("::error::These parts failed: " + ", ".join(dict.fromkeys(bad))); return 1
    print("All parts done"); return 0


if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in JOBS: sys.exit("use: jobs.py " + "|".join(JOBS) + " [part]")
    sys.exit(main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else ""))
