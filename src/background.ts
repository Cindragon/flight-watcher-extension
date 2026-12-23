import { runChecks, type Mode } from './checker';
import { dates, money, route } from './format';
import { withRetry } from './retry';
import { googleFlightsUrl, searchFlights } from './serpapi';
import { loadSettings, loadState, saveState, setChecking, type Message } from './storage';
import type { Quote, Watch } from './types';

const ALARM = 'tick';
const TICK_MINUTES = 15;
const NOTIFICATION = 'fare:';

async function notify(watch: Watch, quote: Quote, deal: boolean, reason: string): Promise<void> {
  await chrome.notifications.create(NOTIFICATION + watch.id, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/128.png'),
    title: `${deal ? '好價：' : ''}${route(watch)} ${money(quote.price)}`,
    message: [dates(watch), quote.summary, reason].filter(Boolean).join('\n'),
    requireInteraction: deal,
  });
  if (deal) {
    await chrome.action.setBadgeBackgroundColor({ color: '#b45309' });
    await chrome.action.setBadgeText({ text: '好價' });
  }
}

let running: Promise<void> | undefined;

/** One run at a time; a second request joins the one in progress. */
function check(mode: Mode): Promise<void> {
  running ??= (async () => {
    // Chrome stops a worker after 30s without extension activity, which a slow
    // search can exceed. This lasts only as long as the run does.
    const keepAlive = setInterval(() => void chrome.runtime.getPlatformInfo(), 20_000);
    try {
      await setChecking(true);
      await runChecks(
        {
          readSettings: loadSettings,
          readState: loadState,
          writeState: saveState,
          search: (watch, key) => withRetry(() => searchFlights(watch, key)),
          notify,
          now: Date.now,
        },
        mode,
      );
    } catch (err) {
      console.error('Price check failed', err);
    } finally {
      clearInterval(keepAlive);
      running = undefined;
      await setChecking(false).catch(() => {});
    }
  })();
  return running;
}

// The alarm only asks "is anything due?", so days when Chrome was closed at the
// chosen hour are caught up on the next tick. Alarms can be lost on a restart.
async function ensureAlarm(): Promise<void> {
  if (!(await chrome.alarms.get(ALARM))) {
    await chrome.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: TICK_MINUTES });
  }
}
void ensureAlarm();

chrome.runtime.onInstalled.addListener(({ reason }) => {
  // Also after an update from a version that did not ask for consent yet.
  if (reason === 'install' || reason === 'update') {
    void loadSettings().then(({ consent }) => {
      if (!consent) return chrome.runtime.openOptionsPage();
    });
  }
  void check('due');
});
chrome.runtime.onStartup.addListener(() => void check('due'));
chrome.alarms.onAlarm.addListener(({ name }) => {
  if (name === ALARM) void check('due');
});

chrome.runtime.onMessage.addListener((message: Message, _sender, reply) => {
  if (message?.type === 'check') {
    void check(message.mode).then(() => reply({ ok: true }));
    return true; // replies later
  }
  if (message?.type === 'test-notification') {
    chrome.notifications
      .create('test', {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/128.png'),
        title: '測試通知',
        message: '看得到這則通知，就代表有好價時也收得到。',
      })
      .then(() => reply({ ok: true }), (err: unknown) => reply({ ok: false, error: String(err) }));
    return true;
  }
  return false;
});

chrome.notifications.onClicked.addListener((id) => {
  void chrome.notifications.clear(id);
  if (!id.startsWith(NOTIFICATION)) return;
  void loadSettings().then(({ watches }) => {
    const watch = watches.find((w) => NOTIFICATION + w.id === id);
    if (watch) return chrome.tabs.create({ url: googleFlightsUrl(watch) });
  });
});
