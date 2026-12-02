"""Which stock list the per-stock scripts use. If data/universe_all.csv exists (the top 750 plus all other main-board NSE stocks),
the per-stock jobs (prices, fundamentals, statements, metrics, DCF and other models, risk, peers) cover all of them.
Market-wide jobs (breadth, relative strength, order flow, news, live prices) keep reading data/universe.csv (the top 750)."""
import os
PATH = "data/universe_all.csv" if os.path.exists("data/universe_all.csv") else "data/universe.csv"
