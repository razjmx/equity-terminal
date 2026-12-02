// land.js - the page signed-out visitors see when login is required (config.js gate:true). Shows what the site offers; the sign-in panel opens from its buttons.
(function () {
  const A = window.TL_AUTH;
  if (!A || !A.gate) return;
  const h = [-2.4, 1.2, 0.4, -0.8, 2.1, 1.7, -1.5, 0.9, 1.1, -0.3, -2.0, 0.6, 2.6, -1.1, 0.2, 1.4, -0.6, -1.8, 0.8, 1.9, 0.3, -0.9, 1.5, -2.2];
  const cell = v => { const a = Math.min(1, Math.abs(v) / 3) * .75 + .15; return '<i style="background:' + (v >= 0 ? 'rgba(18,122,69,' : 'rgba(198,40,40,') + a.toFixed(2) + ')"></i>'; };
  const heat = '<div class="ld-heat">' + h.map(cell).join('') + '</div>';
  const spark = '<svg viewBox="0 0 120 36" class="ld-sp" aria-hidden="true"><path d="M0 28 L10 24 L20 27 L30 18 L42 21 L54 12 L66 16 L78 8 L90 13 L102 5 L120 9" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>';
  const bars = (arr, cls) => '<div class="ld-bars ' + (cls || '') + '">' + arr.map(x => '<i style="height:' + x + '%"></i>').join('') + '</div>';
  const rows = n => Array.from({ length: n }, (_, i) => '<div class="ld-row"><b></b><span style="width:' + (88 - i * 13) + '%"></span><em></em></div>').join('');
  const dots = '<svg viewBox="0 0 120 70" class="ld-dots" aria-hidden="true"><line x1="8" y1="62" x2="114" y2="10" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="3 3"/>' + [[16, 56], [26, 49], [34, 54], [44, 40], [52, 44], [62, 32], [70, 38], [80, 24], [90, 30], [100, 16], [108, 20], [58, 50], [38, 30], [86, 44]].map(p => '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="2.8" fill="currentColor"/>').join('') + '</svg>';
  const feat = (id, ttl, sub, vis, items) => '<article class="ld-f" id="' + id + '"><div class="ld-fv">' + vis + '</div><h3>' + ttl + '</h3><p>' + sub + '</p><ul>' + items.map(x => '<li>' + x + '</li>').join('') + '</ul></article>';
  const faq = (q, a) => '<details><summary>' + q + '</summary><p>' + a + '</p></details>';
  const el = document.createElement('div');
  el.id = 'land';
  el.innerHTML =
    '<header class="ld-nav"><a class="ld-brand" data-go="ld-top" href="#"><img src="favicon-192.png" width="26" height="26" alt=""><span>Analyst Cave</span></a>' +
    '<nav><a data-go="ld-edge" href="#">Our approach</a><a data-go="ld-inside" href="#">What\'s inside</a><a data-go="ld-cover" href="#">Coverage</a><a data-go="ld-faq" href="#">FAQ</a></nav>' +
    '<div class="ld-acts"><button class="ld-ghost" data-auth="in">Sign in</button><button class="ld-pri" data-auth="up">Create account</button></div></header>' +
    '<section class="ld-hero" id="ld-top"><div class="ld-wrap"><p class="ld-eye">Indian equities · Nifty 500 and Microcap 250</p>' +
    '<h1>Value a stock seven ways. Test your view honestly.</h1>' +
    '<p class="ld-lead">An independent research workspace for Indian equities. Compare valuation models side by side, set your own assumptions, and check the evidence behind every signal, across about 750 companies.</p>' +
    '<div class="ld-cta"><button class="ld-pri big" data-auth="up">Create free account</button><button class="ld-ghost big" data-auth="in">Sign in</button></div>' +
    '<p class="ld-note">Sign in with a password, or have a one-time code emailed to you.</p></div>' +
    '<div class="ld-wrap"><div class="ld-mock"><div class="ld-mt"><span>Market overview</span><em>Illustrative preview</em></div>' +
    '<div class="ld-mg"><div class="ld-idx"><b>Index</b>' + spark + '</div><div class="ld-idx dn"><b>Index</b>' + spark + '</div><div class="ld-idx"><b>Index</b>' + spark + '</div>' + heat + '</div></div></div></section>' +
    '<section class="ld-stats"><div class="ld-wrap"><div><b>~750</b><span>stocks covered</span></div><div><b>7</b><span>valuation models</span></div><div><b>5 min</b><span>price refresh in market hours</span></div><div><b>Daily</b><span>fundamentals and order-flow data</span></div></div></section>' +
    '<section class="ld-sec" id="ld-edge"><div class="ld-wrap"><h2>What sets Analyst Cave apart</h2><p class="ld-sub">Built for analysts and serious investors who want to form their own view, not follow someone else\'s.</p><div class="ld-edgeg">' +
    '<article class="ld-e"><span>01</span><h3>Seven valuation models, one view</h3><p>DCF, P/B–ROE, multiples, dividend discount, residual income, asset-based and NAV are calculated for each eligible company and compared on a single summary. Every model flags where it is unreliable, so you know which estimates to lean on and which to set aside.</p></article>' +
    '<article class="ld-e"><span>02</span><h3>Assumptions in your hands</h3><p>Discount rate, equity risk premium and terminal growth start from Indian defaults, with terminal growth anchored to India\'s GDP growth. Every input is adjustable and the results update immediately, so you are testing your own thesis rather than accepting ours.</p></article>' +
    '<article class="ld-e"><span>03</span><h3>Quant methods that show their limits</h3><p>Factor rankings, pairs and mean-reversion rules are benchmarked against random selection and the index before any edge is claimed. Where a method shows no edge, the page says so plainly.</p></article>' +
    '<article class="ld-e"><span>04</span><h3>Order flow you can verify</h3><p>Delivery and price-volume pressure are back-tested and reconciled with NSE\'s daily files. A data-health page shows what updated, what did not, and whether the models pass their own checks.</p></article>' +
    '</div></div></section>' +
    '<section class="ld-sec alt" id="ld-inside"><div class="ld-wrap"><h2>What\'s inside</h2><p class="ld-sub">Everything you check before taking a view on an Indian stock.</p><div class="ld-grid">' +
    feat('ld-f1', 'Market Overview', 'The market at a glance, updated through the trading day.', heat, ['Indices with live levels', 'Top gainers and losers', '52-week highs and lows', 'Index and industry heatmaps']) +
    feat('ld-f2', 'Company Research', 'A page for every stock, from first look to full model.', '<div class="ld-rowv">' + rows(4) + '</div>', ['Financials, ratios and health scores', 'Peer comparison', 'Live price on every page', 'Search by name or symbol']) +
    feat('ld-f3', 'Valuation models', 'Seven ways to value a company, side by side.', bars([38, 62, 86], 'ld-b3'), ['DCF, P/B, multiples, DDM', 'Residual income, asset based, NAV', 'Your own rates and assumptions', 'Summary tab to compare them all']) +
    feat('ld-f4', 'Order Flow', 'Who is actually taking delivery.', bars([30, 52, 40, 70, 58, 82, 64]), ['Delivery % and price-volume pressure', 'Back-test of the signal', 'Checked against NSE daily files']) +
    feat('ld-f5', 'Quant Lab', 'Research methods you can test, including when they show no edge.', dots, ['Factor rankings and back-tests', 'Mean reversion and pairs', 'Kelly sizing, portfolio builder', 'Volatility, VaR and option pricing']) +
    feat('ld-f6', 'Screener and Relative Strength', 'Narrow 750 stocks down to the ones worth opening.', '<div class="ld-chips"><span>ROE</span><span>Growth</span><span>Valuation</span><span>Momentum</span><span>Your formula</span></div>' + '<div class="ld-rowv">' + rows(2) + '</div>', ['Quality, growth and value filters', 'Write your own formula', 'Relative strength vs index']) +
    '</div></div></section>' +
    '<section class="ld-sec alt" id="ld-cover"><div class="ld-wrap ld-two"><div><h2>Built for Indian cash equities</h2><p class="ld-sub left">The Nifty 500 plus the Nifty Microcap 250, with sector and index views across the NSE index family.</p>' +
    '<ul class="ld-tick"><li>Prices refresh every 5 minutes in market hours, so pages follow the market.</li><li>Fundamentals, ratios and models refresh daily from public data.</li><li>Valuation inputs use Indian defaults and are yours to change.</li><li>A data-health page shows what updated and what did not.</li></ul></div>' +
    '<div class="ld-soon"><h3>More coming</h3><p>This page grows with the site. New research tools and coverage will be added here as they launch.</p><button class="ld-pri" data-auth="up">Create account to get started</button></div></div></section>' +
    '<section class="ld-sec" id="ld-faq"><div class="ld-wrap narrow"><h2>Questions</h2>' +
    faq('Is it free?', 'Creating an account is free. You sign in with a password or a one-time code sent to your email.') +
    faq('Where does the data come from?', 'Public sources: Yahoo Finance and NSE. Prices refresh through the trading day, and fundamentals refresh daily.') +
    faq('Is this investment advice?', 'No. This is a research tool. Model values are estimates and every model has limits.') +
    faq('Do the quant models predict prices?', 'No. They are research tools, and the pages show results even when a method has no edge.') +
    '</div></section>' +
    '<section class="ld-end"><div class="ld-wrap"><h2>See it for yourself</h2><p>Create an account and open any of the ~750 stocks.</p><div class="ld-cta c"><button class="ld-pri big" data-auth="up">Create free account</button><button class="ld-ghost big" data-auth="in">Sign in</button></div></div></section>' +
    '<footer class="ld-foot"><div class="ld-wrap"><span>© 2026 Analyst Cave</span><span>Research only. Not investment advice.</span><a href="mailto:the.analyst.cave@gmail.com?subject=Analyst%20Cave%20feedback">Contact us</a></div></footer>';
  document.body.appendChild(el);
  el.addEventListener('click', e => {
    const a = e.target.closest('[data-auth]'); if (a) { e.preventDefault(); A.open && A.open(a.dataset.auth); return; }
    const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); const t = document.getElementById(g.dataset.go); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  });
})();
