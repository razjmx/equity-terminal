// land.js - the page signed-out visitors see when login is required (config.js gate:true). Shows what the site offers; the sign-in page opens from its buttons.
(function () {
  const A = window.TL_AUTH;
  if (!A || !A.gate) return;
  const shot = (f, alt, lazy) => '<figure class="ld-shot"><div class="ld-bar"><i></i><i></i><i></i></div><img src="land/' + f + '.jpg" alt="' + alt + '" width="1600" height="' + (f === 'market' ? 854 : 979) + '"' + (lazy ? ' loading="lazy"' : '') + '></figure>';
  const row = (id, flip, ttl, sub, items, img, alt) => '<section class="ld-row' + (flip ? ' flip' : '') + '" id="' + id + '"><div class="ld-wrap"><div class="ld-rt"><h3>' + ttl + '</h3><p>' + sub + '</p><ul>' + items.map(x => '<li>' + x + '</li>').join('') + '</ul></div><div class="ld-ri">' + shot(img, alt, true) + '</div></div></section>';
  const edge = (n, t, p) => '<article class="ld-e"><span>' + n + '</span><h3>' + t + '</h3><p>' + p + '</p></article>';
  const faq = (q, a) => '<details><summary>' + q + '</summary><p>' + a + '</p></details>';
  const el = document.createElement('div');
  el.id = 'land';
  el.innerHTML =
    '<header class="ld-nav"><a class="ld-brand" data-go="ld-top" href="#"><img src="favicon-192.png" width="26" height="26" alt=""><span>Analyst Cave</span></a>' +
    '<nav><a data-go="ld-edge" href="#">Our approach</a><a data-go="ld-val" href="#">Product</a><a data-go="ld-cover" href="#">Coverage</a><a data-go="ld-faq" href="#">FAQ</a></nav>' +
    '<div class="ld-acts"><button class="ld-pri" data-auth="up">Sign in / Sign up</button></div></header>' +
    '<section class="ld-hero" id="ld-top"><div class="ld-wrap ld-hg"><div class="ld-ht"><p class="ld-eye">Indian stocks · Mutual funds · ETFs</p>' +
    '<h1>Value a stock nine ways. Test your view honestly.</h1>' +
    '<p class="ld-lead">An independent research workspace for Indian stocks, mutual funds and ETFs. Compare valuation models side by side, set your own assumptions, and check the evidence behind every signal. Full research on the top 750 companies, with prices and key ratios for 2,600+ listed stocks.</p>' +
    '<div class="ld-cta"><button class="ld-pri big" data-auth="up">Get started free</button></div>' +
    '<p class="ld-note">Continue with Google, or use your email.</p></div>' +
    '<div class="ld-hi">' + shot('market', 'Market overview with index charts') + '</div></div></section>' +
    '<section class="ld-stats"><div class="ld-wrap"><div><b>2,600+</b><span>listed stocks</span></div><div><b>9</b><span>valuation models</span></div><div><b>5 min</b><span>price refresh in market hours</span></div><div><b>1,800+</b><span>mutual funds and 350+ ETFs</span></div></div></section>' +
    '<section class="ld-sec" id="ld-edge"><div class="ld-wrap"><h2>What sets Analyst Cave apart</h2><p class="ld-sub">Built for analysts and serious investors who want to form their own view, not follow someone else\'s.</p><div class="ld-edgeg">' +
    edge('01', 'Nine valuation models, one view', 'DCF, price and EV multiples, dividend discount, residual income, asset-based, earnings power, Graham value and sum of the parts are calculated for each eligible company and compared on a single summary. Every model flags where it is unreliable, so you know which estimates to lean on and which to set aside.') +
    edge('02', 'Assumptions in your hands', 'Discount rate, equity risk premium and terminal growth start from Indian defaults, with terminal growth anchored to India\'s GDP growth. Every input is adjustable and the results update immediately, so you are testing your own thesis rather than accepting ours.') +
    edge('03', 'Quant methods that show their limits', 'Factor rankings, pairs and mean-reversion rules are benchmarked against random selection and the index before any edge is claimed. Where a method shows no edge, the page says so plainly.') +
    edge('04', 'Order flow you can verify', 'Delivery and price-volume pressure are back-tested and reconciled with NSE\'s daily files. A data-health page shows what updated, what did not, and whether the models pass their own checks.') +
    '</div></div></section>' +
    row('ld-val', false, 'Valuation models with your own assumptions', 'Open any company and value it nine ways. Change the risk-free rate, equity risk premium or terminal growth and watch every model respond.', ['DCF with sensitivity and reverse DCF', 'Price and EV multiples, DDM, residual income', 'Asset based, earnings power, Graham value, sum of the parts', 'Summary tab to compare them all'], 'valuation', 'DCF valuation page for a company') +
    row('ld-of', true, 'Order flow across the market', 'See where delivery and price-volume pressure are building, by NSE group or stock, refreshed through the session.', ['Market X-ray by industry group', 'Bullish and bearish lists with score and risk-reward', 'Delivery % and FII change', 'Checked against NSE\'s official figures'], 'orderflow', 'Order flow page with market X-ray and bullish list') +
    row('ld-q', false, 'Quant Lab', 'Factor rankings and tested methods in one place, with the weights set by you.', ['Composite rankings on value, quality, momentum, low volatility and growth', 'Factor back-tests, market structure, mean reversion and pairs', 'Kelly position sizing and a portfolio builder'], 'quant', 'Quant Lab factor rankings') +
    row('ld-s', true, 'Screener', 'Narrow about 750 stocks to the few worth opening, with ready-made screens or your own formula.', ['Quality, value, growth and momentum screens', 'Build filters or write a formula', 'Summary, sector exposure and metric distributions'], 'screener', 'Stock screener with filters and results') +
    '<section class="ld-sec alt" id="ld-cover"><div class="ld-wrap ld-two"><div><h2>Built for Indian markets</h2><p class="ld-sub left">Full research on the top 750 stocks. Prices and key ratios for 2,600+ listed stocks. About 1,800 direct-plan mutual funds and 350+ ETFs, each with returns, risk, fund details, holdings and a SIP calculator.</p>' +
    '<ul class="ld-tick"><li>Prices refresh every 5 minutes in market hours, so pages follow the market.</li><li>Fundamentals, ratios and models refresh daily from public data. Mutual fund NAVs update every night.</li><li>Mutual funds and ETFs sit in their own section, switched with one click from Stocks.</li><li>Valuation inputs use Indian defaults and are yours to change.</li><li>A data-health page shows what updated and what did not.</li></ul></div>' +
    '<div class="ld-soon"><h3>More coming</h3><p>This page grows with the site. New research tools and coverage will be added here as they launch.</p><button class="ld-pri" data-auth="up">Get started free</button></div></div></section>' +
    '<section class="ld-sec" id="ld-faq"><div class="ld-wrap narrow"><h2>Questions</h2>' +
    faq('Is it free?', 'Yes, an account is free. Continue with Google, or use your email with a password or a one-time code.') +
    faq('Where does the data come from?', 'Public sources: Yahoo Finance and NSE for stocks, and AMFI and mfapi.in for mutual fund NAVs, expense ratios and fund size. Fund holdings and managers come from public fund pages. Prices refresh through the trading day, and fundamentals refresh daily.') +
    faq('Is this investment advice?', 'No. This is a research tool. Model values are estimates and every model has limits.') +
    faq('Do the quant models predict prices?', 'No. They are research tools, and the pages show results even when a method has no edge.') +
    '</div></section>' +
    '<section class="ld-end"><div class="ld-wrap"><h2>See it for yourself</h2><p>Create an account and open any stock, mutual fund or ETF.</p><div class="ld-cta c"><button class="ld-pri big" data-auth="up">Get started free</button></div></div></section>' +
    '<footer class="ld-foot"><div class="ld-wrap"><span>© 2026 Analyst Cave</span><span>Research only. Not investment advice.</span><a href="mailto:the.analyst.cave@gmail.com?subject=Analyst%20Cave%20feedback">Contact us</a></div></footer>';
  document.body.appendChild(el);
  el.addEventListener('click', e => {
    const a = e.target.closest('[data-auth]'); if (a) { e.preventDefault(); A.open && A.open(a.dataset.auth); return; }
    const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); const t = document.getElementById(g.dataset.go); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  });
})();
