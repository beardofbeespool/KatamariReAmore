// How long the menu stands still while it loads its music: main thread tasks over 50 ms in the first 15 seconds, with an import in the browser. PROFILE=folder BASE=http://localhost:8124/ node tests/longmenu.js go
if (process.argv[2] !== 'go') { console.log('needs an import, see the first line'); process.exit(0); }
const { chromium } = require('playwright'), B = process.env.BASE;
(async () => {
  const c = await chromium.launchPersistentContext(process.env.PROFILE, { viewport: { width: 900, height: 500 }, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] }), p = await c.newPage(); await c.addInitScript(() => { window.KALONE = true; });
  { const n = await p.context().newCDPSession(p); await n.send('Network.enable'); await n.send('Network.setCacheDisabled', { cacheDisabled: true }); }
  await p.addInitScript(() => { window.__o = []; new PerformanceObserver(l => { for (const e of l.getEntries()) __o.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] }); });
  for (const q of ['menu.html', 'menu.html?screen=stage']) { await p.goto(B + q); await p.waitForTimeout(1000); await p.mouse.click(5, 5); await p.waitForTimeout(600); await p.mouse.click(5, 5); await p.waitForTimeout(12000); console.log(q, JSON.stringify(await p.evaluate(() => __o))); } await c.close();
})();
