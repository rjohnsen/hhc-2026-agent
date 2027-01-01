const { chromium } = require("playwright-core");

(async () => {
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");

  const page = browser.contexts()
    .flatMap(c => c.pages())
    .find(p => p.url().startsWith(
      "https://portal.2026.holidayhackchallenge.com"
    ));

  if (!page) throw new Error("Portal-fanen ble ikke funnet");

  const canvas = page.locator("#canvas");
  await canvas.waitFor({ state: "visible" });

  const bounds = await canvas.boundingBox();
  const x = bounds.x + bounds.width * 0.455;
  const y = bounds.y + bounds.height * 0.626;

  await page.mouse.click(x, y);
  await page.waitForTimeout(500);

  console.log("Clicked:", { x, y });

  console.log("Controller:", await page.evaluate(() => ({
    phase: window.__hhcLevelController?.phase,
    events: window.__hhcLevelController?.events
  })));

  await page.screenshot({ path: "room-after-click.png" });
})().catch(console.error);
