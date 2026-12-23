// Draws the 1280x800 store screenshots from the real extension, with sample
// prices and no network: npm run store
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const extension = path.resolve('dist');
const profile = await mkdtemp(path.join(tmpdir(), 'fw-store-'));
const out = path.resolve('store/screenshots');
await mkdir(out, { recursive: true });

const day = (offset) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString('sv');
const trip = (to, from = 60, nights = 5) => ({ id: `TPE_${to}`, from: 'TPE', to, outbound: day(from), return: day(from + nights) });
const history = (low, high) => Array.from({ length: 20 }, (_, i) => ({ day: day(i - 20), price: Math.round(low + (high - low) * ((i * 7) % 20) / 19) }));
const entry = (price, low, high, summary, deal) => {
  const at = Date.now();
  return {
    points: [...history(low, high), { day: day(0), price }],
    latest: { price, summary, at, deal, reason: deal ? '比近期大部分日子便宜' : '近期一般價格' },
    lastAttemptAt: at, attemptDay: day(0), attempts: 1, doneDay: day(0),
  };
};
const watches = [trip('NRT,HND'), trip('KIX', 75), { ...trip('CTS', 90, 6), favourite: true }];
const state = {
  [watches[0].id]: entry(7480, 8100, 11200, '長榮航空，直飛', true),
  [watches[1].id]: entry(8620, 7900, 9900, '樂桃航空，直飛', false),
  [watches[2].id]: entry(12350, 11200, 14800, '中華航空，直飛', false),
};

const context = await chromium.launchPersistentContext(profile, {
  channel: 'chromium', headless: true, locale: 'zh-TW', colorScheme: 'light', deviceScaleFactor: 2,
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
const plain = await chromium.launch({ channel: 'chromium' });
try {
  const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await context.setOffline(true);
  await sw.evaluate((data) => chrome.storage.local.set(data), {
    settings: { serpApiKey: 'sample-key-for-pictures', consent: true, checkHour: 8, notify: 'deals', watches }, state,
  });
  const base = `chrome-extension://${new URL(sw.url()).host}`;
  const shoot = async (file, width, height, prepare = async () => {}) => {
    const page = await context.newPage();
    await page.setViewportSize({ width, height });
    await page.goto(`${base}/${file}`);
    await page.locator('.trip, fieldset').first().waitFor();
    await prepare(page);
    const png = await page.screenshot({ fullPage: file === 'popup.html' });
    await page.close();
    return `data:image/png;base64,${png.toString('base64')}`;
  };
  const scrollTo = (selector) => (page) => page.locator(selector).first().evaluate((e) => e.scrollIntoView());
  const pictures = [
    ['1-prices', '便宜的時候，\n通知你', '每天自動查價。\n比近期大部分日子便宜，就跳出桌面通知。', await shoot('popup.html', 360, 200), 350],
    ['2-trips', '想去哪裡，\n填好就開始', '每天自動查最多 5 條航線，\n其他想去的地方先放進最愛。', await shoot('options.html', 720, 700, scrollTo('section:nth-of-type(2)')), 690],
    ['3-privacy', '你同意後，\n才會傳送', 'API key 和航線只用來向 SerpApi 查票價。\n沒有廣告，也沒有追蹤。', await shoot('options.html', 720, 700), 690],
  ];
  const page = await plain.newPage({ viewport: { width: 1280, height: 800 } });
  for (const [name, title, text, image, width] of pictures) {
    await page.setContent(`<style>
      body { margin: 0; width: 1280px; height: 800px; display: grid; grid-template-columns: 1fr ${width}px; gap: 48px; align-items: center; padding: 0 64px; box-sizing: border-box; background: #12588a; color: #fff; font-family: "Segoe UI", "Microsoft JhengHei UI", "PingFang TC", "Noto Sans CJK TC", sans-serif; }
      h1 { margin: 0 0 20px; font-size: 48px; line-height: 1.3; white-space: pre-line; } p { margin: 0; font-size: 21px; line-height: 1.7; white-space: pre-line; } small { display: block; margin-top: 28px; font-size: 14px; color: #c5dbe9; }
      img { width: 100%; display: block; border-radius: 12px; }
    </style><div><h1></h1><p></p>${name === '1-prices' ? '<small>畫面中的票價為示範資料</small>' : ''}</div><img>`);
    await page.evaluate(([t, p, src]) => {
      document.querySelector('h1').textContent = t;
      document.querySelector('p').textContent = p;
      const img = document.querySelector('img');
      img.src = src;
      return img.decode();
    }, [title, text, image]);
    await page.screenshot({ path: `${out}/${name}.png` });
    console.log(`store/screenshots/${name}.png`);
  }
} finally {
  await Promise.all([context.close(), plain.close()]);
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
