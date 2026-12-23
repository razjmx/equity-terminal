# Equity Terminal

A research terminal for Indian cash equities, shown on the site as **Analyst Cave**. It covers about 2,600 listed stocks. Market-wide pages (breadth, order-flow ranking, relative strength) use the top 750 (Nifty 500 + Microcap 250). It runs entirely on GitHub: scheduled jobs refresh the data and a static website (GitHub Pages) displays it. No servers and no paid services.

**Site:** https://razjmx.github.io/equity-terminal/ (sign-in required; to open it to everyone, set `lockAll: false` and `gate: false` in `config.js`)

## What you get

- **Market Overview**
  - Index levels and a top ticker bar showing the 1-day change.
  - **Top gainers and losers.**
  - **Index heatmap** in the style of NSE's page: menus for Broad Market, Sectoral, Thematic and Strategy indices, time frames from 1D to 1Y, and coloured tiles. Click an index to see its stocks.
  - **Stocks by industry** heatmap (NSE group, sector, industry or basic industry), with click-through to the stocks.
- **Company Research**: search any listed stock. Outside the top 750, data can be thinner and some tabs may be empty.
  - **Overview**: price chart, key ratios, technicals, volatility, risk and a trending / mean-reverting check.
  - **Financials**: profit and loss, balance sheet, cash flow and shareholding, with ratios.
  - **Valuation**: DCF with editable inputs (terminal growth defaults to India GDP growth), P/B–ROE for financials, NAV for real estate and REITs, and a reverse DCF. Bear, base and bull cases.
  - **Peers**: comparison with companies in the same industry, plus industry and sector pages.
- **Order Flow**: delivery percentage and price-volume pressure for each stock, a score history, a back-test of the score, a check of our data against NSE's daily file, and intraday VWAP / TWAP volume profiles.
- **Relative Strength** and **Screener**, including CAN SLIM screens.
- **FII / DII, IPOs, F&O, deals and insider trades**, plus global markets and REITs.
- **Mutual funds and ETFs**: fund research, screener, compare and NFOs.
- **Portfolios**: shared portfolios with CAGR and XIRR, and a portfolio review tool that reads and fills an Excel file.
- **AIF / PMS tracker**: an editable workbook, saved in Supabase.
- **Hidden for now**: the Quant Lab page and the Quant tab on each stock (factors, PCA, mean reversion, pairs, Kelly, portfolio builder, VaR, option pricer, simulation). The jobs still run and the code is still in `app.js`.
- **Data health**: whether each data file is fresh, whether the automatic updates ran, and whether the models pass their own checks (for example predicted against realised risk, and whether pair selection beat random pairs).
- **Info buttons**: a small "i" next to each model explains what it is and how to read it.

## Notes

- Models, ratios, statements and back-tests use end-of-day data, refreshed after the market closes.
- Prices are near-live in market hours, not real-time. They come from the Groww API through scheduled jobs, typically 5 to 10 minutes behind:
  - **Live prices**: scheduled every 5 minutes for about 1,000 stocks, and about every 15 minutes for the rest.
  - **Order flow live**: scheduled about every 15 minutes for the top 750 stocks.
  - If a job stops, the page goes back to the last close. The job can still show as successful, so check `live_log.txt` on the `live` branch.
  - The jobs need `GROWW_TOTP_TOKEN` and `GROWW_TOTP_SECRET` in GitHub Secrets. To switch live data off, clear `LIVE_URL` and `OFLIVE_URL` in `config.js`.
- After a split or bonus issue, the daily refresh restates the saved share count and book value. `data/price_sync.txt` lists what it changed or could not match.
- End-of-day prices and statements come from Yahoo Finance. Shareholding, the stock list, index levels and the delivery data come from NSE.
- The models are research tools. Several are tested against data they were not fitted on, and the page says so when a model shows no edge (for example pairs selection and mean reversion). A model that fits the past can still fail in the future.
- Back-tests use today's index members, so stocks that were removed are missing (survivorship bias flatters results). Costs and market impact are only roughly included.
- Valuations and screens are estimates from a model, not investment advice.
