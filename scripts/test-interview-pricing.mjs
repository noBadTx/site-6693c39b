// Run against a packaged site: node scripts/test-interview-pricing.mjs <origin>
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch();
try {
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    await page.goto(new URL('/pricing/', process.argv[2]).href);
    const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Interview', exact: true }) });
    const offer = '$8 for the first month on your first purchase, then $10/month. Returning subscribers pay $10/month.';
    for (const [index, period] of ['monthly', 'annual', 'monthly'].entries()) {
      if (index) await page.getByRole('button', { name: period === 'annual' ? 'Annual' : 'Monthly', exact: true }).click();
      await card.getByText(period === 'monthly' ? offer : '$100 / year', { exact: true }).waitFor({ state: 'visible' });
      const text = await card.innerText();
      if (period === 'annual') {
        assert.match(text, /\$8\.33 \/ month equivalent/);
        assert.doesNotMatch(text, /first month|\$8(?![\d.])|\$10\/month/);
      }
      const href = await card.getByRole('link', { name: 'Review Interview pricing' }).getAttribute('href');
      assert.equal(href, `/checkout/?plan=interview&period=${period}`);
      console.log({ width, period, text, href });
    }
    await context.close();
  }
} finally { await browser.close(); }
