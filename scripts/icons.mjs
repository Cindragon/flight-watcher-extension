// Redraws static/icons/*.png from the SVG below: node scripts/icons.mjs
import { chromium } from 'playwright';

// A luggage tag with a falling price line.
const svg = (viewBox) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="100%" height="100%">
  <path d="M11 2h10l8 8v16a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V10z" fill="#12588a"/>
  <circle cx="16" cy="8.5" r="2.4" fill="#fff"/>
  <path d="M8 15.5l5.5 4 3-2.5 7 7" fill="none" stroke="#ffb35c" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
// The Chrome Web Store asks for 96px artwork inside the 128px icon.
const browser = await chromium.launch({ channel: 'chromium' });
for (const size of [16, 32, 48, 128]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg(size === 128 ? '-2.67 -2.67 37.34 37.34' : '0 0 32 32')}`);
  await page.screenshot({ path: `static/icons/${size}.png`, omitBackground: true });
  await page.close();
}
await browser.close();
