"""Which stock list the per-stock scripts use: the top 750 (data/universe.csv) only. Formerly, if data/universe_all.csv existed (the top 750 plus all other main-board NSE stocks),
the per-stock jobs (prices, fundamentals, statements, metrics, DCF and other models, risk, peers) cover all of them.
Market-wide jobs (breadth, relative strength, order flow, news, live prices) keep reading data/universe.csv (the top 750)."""
import os
PATH = "data/universe.csv"   # top 750 only; the extended list (universe_all.csv) is no longer used
