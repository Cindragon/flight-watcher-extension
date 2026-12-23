// Loads the built extension in Chromium and uses it like a person would,
// against a fake SerpApi on localhost. Run with: npm run test:e2e
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const KEY = 'good-key';
const searches = [];
let requests = 0;
const failOnce = new Set(['KIX', 'FUK']);

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const send = (status, body, delay = 0) =>
    setTimeout(() => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body)), delay);
  requests += 1;
  if (url.searchParams.get('api_key') !== KEY) return send(401, { error: 'Invalid API key.' });
  if (url.pathname === '/account.json') return send(200, { total_searches_left: 87 });
  const to = url.searchParams.get('arrival_id');
  searches.push(to);
  if (failOnce.delete(to)) return send(503, { error: "We couldn't get valid results for this search. Please try again later." });
  const fares = {
    OKA: { price: 5200, airline: 'Peach', level: 'typical' },
    KIX: { price: 7333, airline: '<img src=x onerror=alert(1)>', level: 'low' },
    'NRT,HND': { price: 8236, airline: 'EVA Air', level: 'typical' },
    FUK: { price: 6100, airline: 'Tigerair Taiwan', level: 'typical', delay: 27_000 }, // as slow as real ones get
  };
  const fare = fares[to];
  if (!fare) return send(200, {});
  return send(200, { best_flights: [{ price: fare.price, flights: [{ airline: fare.airline }] }], price_insights: { price_level: fare.level } }, fare.delay);
});
await new Promise((resolve, reject) => server.on('error', reject).listen(43117, '127.0.0.1', resolve));

const extension = path.resolve('dist-e2e');
const profile = await mkdtemp(path.join(tmpdir(), 'fw-ext-'));
const shots = path.resolve('e2e/screenshots');
await mkdir(shots, { recursive: true });
const launch = () =>
  chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    locale: 'zh-TW',
    viewport: { width: 900, height: 1000 },
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
const worker = async (context) => context.serviceWorkers()[0] ?? context.waitForEvent('serviceworker');
const day = (offset) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString('sv');
const problems = [];
const watchErrors = (page) => page.on('pageerror', (e) => problems.push(e.message)).on('dialog', (d) => (problems.push('dialog'), d.dismiss()));
const step = (text) => console.log(`✓ ${text}`);

let context = await launch();
try {
  let sw = await worker(context);
  const base = `chrome-extension://${new URL(sw.url()).host}`;
  const openPopup = async () => {
    const page = await context.newPage();
    watchErrors(page);
    await page.setViewportSize({ width: 360, height: 560 });
    await page.goto(`${base}/popup.html`);
    return page;
  };

  let popup = await openPopup();
  await popup.getByText('開始設定').waitFor();
  assert.equal(await popup.locator('#check').isVisible(), false);
  await popup.screenshot({ path: `${shots}/popup-empty.png` });
  await popup.close();
  step('a new user is sent to the settings');

  const options = await context.newPage();
  watchErrors(options);
  await options.goto(`${base}/options.html`);
  await options.getByRole('button', { name: '儲存設定' }).click();
  await options.getByText('請填入 API key').waitFor();
  await options.getByText('目的地請填').waitFor();
  assert.deepEqual(await sw.evaluate(() => chrome.storage.local.get()), {});
  await options.getByText('請先勾選同意').waitFor();
  step('an incomplete form is not saved');

  await options.getByLabel('API key', { exact: true }).fill(KEY);
  await options.getByRole('button', { name: '測試 key' }).click();
  await options.getByText('請先勾選同意').waitFor();
  assert.equal(requests, 0);
  await options.getByLabel('我同意').check();
  step('nothing is sent before the user agrees');

  await options.getByLabel('API key', { exact: true }).fill('wrong');
  await options.getByRole('button', { name: '測試 key' }).click();
  await options.getByText('API key 無效').waitFor();
  await options.getByLabel('API key', { exact: true }).fill(KEY);
  await options.getByRole('button', { name: '測試 key' }).click();
  await options.getByText('還剩 87 次查詢').waitFor();
  assert.equal(searches.length, 0);
  step('the key is checked without a flight search');

  const fill = async (n, to, out, back) => {
    const row = options.locator('fieldset').nth(n);
    await row.getByLabel('目的地').fill(to);
    await row.getByLabel('去程').fill(out);
    if (back) await row.getByLabel('回程').fill(back);
  };
  await fill(0, 'nrt,hnd', day(80), day(85));
  await options.getByRole('button', { name: '新增航線' }).click();
  await fill(1, 'nrt,hnd', day(80), day(85));
  await options.getByRole('button', { name: '儲存設定' }).click();
  await options.getByText('這條航線重複了').waitFor();
  await fill(1, 'KIX', day(80), day(85));
  await options.getByRole('button', { name: '儲存設定' }).click();
  await options.getByText('已儲存').waitFor();
  await options.screenshot({ path: `${shots}/options.png`, fullPage: true });
  await options.emulateMedia({ colorScheme: 'dark' });
  await options.setViewportSize({ width: 390, height: 800 });
  assert.ok(await options.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'options page scrolls sideways');
  await options.screenshot({ path: `${shots}/options-dark-narrow.png`, fullPage: true });

  const stored = await sw.evaluate(async () => JSON.stringify(await chrome.storage.local.get()));
  assert.match(stored, /"settings":\{"data":|"settings":\{"iv":/);
  assert.ok(!stored.includes(KEY) && !stored.includes('KIX'), 'settings are readable in storage');
  step('settings are saved encrypted');

  popup = await openPopup();
  await popup.getByText('TWD 7,333').first().waitFor({ timeout: 20_000 });
  await popup.getByText('TWD 8,236').first().waitFor();
  assert.deepEqual(searches, ['NRT,HND', 'KIX', 'KIX']);
  assert.equal(await popup.locator('img').count(), 0);
  await popup.getByText('<img src=x').first().waitFor();
  assert.match(await popup.getByRole('link').first().getAttribute('href'), /^https:\/\/www\.google\.com\/travel\/flights\?/);
  assert.ok(await popup.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'popup scrolls sideways');
  step('saving looks up both trips, retrying the one that failed');

  const shown = await sw.evaluate(() => chrome.notifications.getAll());
  assert.deepEqual(Object.keys(shown).map((id) => id.split('_')[1]), ['KIX']);
  step('only the deal is notified');

  await popup.getByRole('button', { name: '立即查價' }).click();
  await popup.getByRole('button', { name: '查價中…' }).waitFor();
  await popup.getByRole('button', { name: '立即查價' }).waitFor();
  assert.equal(searches.length, 5);
  assert.equal(await sw.evaluate(() => chrome.action.getBadgeText({})), '');
  await popup.screenshot({ path: `${shots}/popup.png`, fullPage: true });
  await popup.emulateMedia({ colorScheme: 'dark' });
  await popup.screenshot({ path: `${shots}/popup-dark.png`, fullPage: true });
  step('a manual check works and does not repeat the alert');

  await options.emulateMedia({ colorScheme: 'light' });
  await options.setViewportSize({ width: 900, height: 1000 });
  await options.getByRole('button', { name: '新增航線' }).click();
  await fill(2, 'OKA', day(90));
  await options.locator('fieldset').nth(2).getByLabel('每天自動查價').uncheck();
  await options.getByText('最愛 1 條').waitFor();
  await options.getByRole('button', { name: '儲存設定' }).click();
  await options.getByText('已儲存').waitFor();
  await popup.emulateMedia({ colorScheme: 'light' });
  await popup.getByText('還沒查過價格').waitFor();
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(searches.length, 5);
  await popup.getByRole('button', { name: '查一次' }).click();
  await popup.getByText('TWD 5,200').first().waitFor();
  assert.deepEqual(searches.splice(5), ['OKA']);
  await popup.getByText('上次查到的價格').waitFor();
  step('a favourite costs nothing until it is checked by hand');

  await popup.getByText('價格紀錄').nth(2).click();
  await popup.getByRole('list', { name: '價格紀錄' }).getByText('Peach').waitFor();
  assert.ok(await popup.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'popup scrolls sideways');
  await popup.screenshot({ path: `${shots}/popup-favourite.png`, fullPage: true });
  await options.screenshot({ path: `${shots}/options-favourite.png`, fullPage: true });
  step('earlier prices can be opened');

  await options.getByRole('button', { name: '傳送測試通知' }).click();
  await options.getByText('已送出').waitFor();
  assert.ok('test' in (await sw.evaluate(() => chrome.notifications.getAll())));
  step('the test notification is shown');

  await context.close();
  context = await launch();
  sw = await worker(context);
  popup = await openPopup();
  await popup.getByText('TWD 7,333').first().waitFor();
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(searches.length, 5);
  const alarm = await sw.evaluate(() => chrome.alarms.get('tick'));
  assert.equal(alarm?.periodInMinutes, 15);
  step('after a restart: settings kept, alarm set, no second search that day');

  // Yesterday's data and a very slow answer, started by the alarm alone.
  await popup.close();
  // Saved unencrypted, as versions before 1.0.0 did.
  await sw.evaluate(async ([out, key]) => {
    const settings = { serpApiKey: key, consent: true, checkHour: 8, notify: 'deals' };
    const slow = { id: 'slow', from: 'TPE', to: 'FUK', outbound: out };
    await chrome.storage.local.set({ settings: { ...settings, watches: [slow] } });
    await chrome.alarms.create('tick', { delayInMinutes: 0.01, periodInMinutes: 15 });
  }, [day(80), KEY]);
  popup = await openPopup();
  await popup.getByText('TWD 6,100').first().waitFor({ timeout: 60_000 });
  assert.deepEqual(searches.slice(5), ['FUK', 'FUK']);
  step('the alarm runs a check, and the worker survives a 27s answer after a retry');

  // A daily trip that departed yesterday, next to one still to come.
  await sw.evaluate(async ([out, past, key]) => {
    const watches = [{ id: `TPE_KIX_${past}_oneway`, from: 'TPE', to: 'KIX', outbound: past }, { id: 'slow', from: 'TPE', to: 'FUK', outbound: out }];
    await chrome.storage.local.set({ settings: { serpApiKey: key, consent: true, checkHour: 8, notify: 'deals', watches } });
  }, [day(80), day(-1), KEY]);
  const later = await context.newPage();
  watchErrors(later);
  await later.goto(`${base}/options.html`);
  const old = later.locator('fieldset').first();
  await old.getByText('出發日已到').waitFor();
  assert.equal(await old.getByLabel('每天自動查價').isDisabled(), true);
  await later.locator('fieldset').nth(1).getByLabel('每天自動查價').uncheck(); // so that saving starts no search
  await later.getByRole('button', { name: '儲存設定' }).click();
  await later.getByText('已儲存').waitFor();
  await later.setViewportSize({ width: 900, height: 1000 });
  await old.screenshot({ path: `${shots}/options-departed.png` });
  await popup.locator('#favourites').getByText('出發日已到').waitFor();
  await old.getByLabel('去程').fill(day(-2));
  await later.getByRole('button', { name: '儲存設定' }).click();
  await old.getByText('去程日期要在今天之後').waitFor();
  assert.equal(searches.length, 7);
  step('settings can be saved with a trip that has departed');

  assert.deepEqual(problems, []);
  console.log('All good.');
} finally {
  await context.close();
  server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
