const { chromium } = require('playwright-core');

(async () => {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');

  const pages = browser.contexts().flatMap(c => c.pages());

  for (const page of pages.filter(p =>
    p.url().startsWith('https://portal.2026.holidayhackchallenge.com')
  )) {
    console.log({
      target: page.url(),
      controller: await page.evaluate(() => ({
        index: window.__hhcLevelController?.index,
        mode: window.__hhcLevelController?.mode,
        phase: window.__hhcLevelController?.phase
      }))
    });
  }

  await browser.close();
})().catch(console.error);
