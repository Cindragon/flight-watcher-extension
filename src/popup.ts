import { MIN_SAMPLES } from './deals';
import { byId, el } from './dom';
import { dates, money, route, shortDate } from './format';
import { googleFlightsUrl } from './serpapi';
import type { Mode } from './checker';
import { localDay } from './settings';
import { isChecking, loadSettings, loadState, type Message } from './storage';
import type { Watch, WatchState } from './types';

const trips = byId('trips');
const favouriteTrips = byId('favourite-trips');
const checkButton = byId<HTMLButtonElement>('check');
const footer = byId('footer');

function when(at: number): string {
  const time = new Date(at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });
  const day = localDay(at);
  return `${day === localDay(Date.now()) ? '今天' : shortDate(day)} ${time}`;
}

/** Trips whose price list is open; the cards are redrawn whenever something is saved. */
const opened = new Set<string>();

function history(watch: Watch, points: WatchState['points']): HTMLElement | null {
  if (!points.length) return null;
  const lowest = Math.min(...points.map((p) => p.price));
  const list = el(
    'ol',
    {},
    ...points.toReversed().map((p) =>
      el(
        'li',
        { className: p.price === lowest ? 'lowest' : '' },
        el('span', { textContent: shortDate(p.day) }),
        el('span', { className: 'muted', textContent: p.summary ?? '' }),
        el('span', { textContent: `${p.price === lowest ? '最低 ' : ''}${money(p.price)}` }),
      ),
    ),
  );
  list.tabIndex = 0; // so that the keyboard can scroll it
  list.setAttribute('aria-label', `${route(watch)} 價格紀錄`);
  const details = el('details', { open: opened.has(watch.id) }, el('summary', { textContent: `價格紀錄（${points.length} 天）` }), list);
  details.addEventListener('toggle', () => (details.open ? opened.add(watch.id) : opened.delete(watch.id)));
  return details;
}

function check(mode: Mode): void {
  document.querySelectorAll<HTMLButtonElement>('#check, .check-one').forEach((b) => (b.disabled = true));
  const message: Message = { type: 'check', mode };
  void chrome.runtime.sendMessage(message).catch((err: unknown) => console.warn(err)).finally(render);
}

function checkOne(watch: Watch, checking: boolean): HTMLElement {
  const button = el('button', { type: 'button', className: 'secondary check-one', textContent: '查一次', disabled: checking, title: '會用掉 1 次查詢額度' });
  button.setAttribute('aria-label', `查一次 ${route(watch)}`);
  button.addEventListener('click', () => check({ only: watch.id }));
  return button;
}

function card(watch: Watch, state: WatchState | undefined, checking: boolean): HTMLElement {
  const departed = watch.outbound <= localDay(Date.now());
  const latest = state?.latest;
  const lowest = state?.points.length ? Math.min(...state.points.map((p) => p.price)) : undefined;
  let status = '還沒查過價格';
  if (departed) status = '出發日已到，不再查價';
  else if (state?.error) status = `上次查價失敗：${state.error}`;
  else if (state?.noFlights) status = '上次沒有查到航班';
  // Favourites do not collect a price a day, so "collecting" would mislead.
  else if (latest) status = watch.favourite && !latest.deal && state.points.length <= MIN_SAMPLES ? '上次查到的價格' : latest.reason;
  else if (checking && !watch.favourite) status = '正在查價…';

  return el(
    'article',
    { className: `trip${latest?.deal && !departed ? ' deal' : ''}` },
    el('div', { className: 'where' }, el('h2', { textContent: route(watch) }), el('p', { className: 'muted', textContent: dates(watch) })),
    el(
      'div',
      { className: 'fare' },
      el('p', { className: 'price', textContent: latest ? money(latest.price) : '—' }),
      lowest === undefined ? null : el('p', { className: 'muted', textContent: `近期最低 ${money(lowest)}` }),
    ),
    el('p', { className: state?.error && !departed ? 'status error' : 'status', textContent: status }),
    el(
      'p',
      { className: 'meta muted' },
      latest ? `${when(latest.at)}${latest.summary ? `・${latest.summary}` : ''}` : '',
    ),
    history(watch, state?.points ?? []),
    el('a', { href: googleFlightsUrl(watch), target: '_blank', rel: 'noopener noreferrer', textContent: '在 Google Flights 查看' }),
    watch.favourite && !departed ? checkOne(watch, checking) : null,
  );
}

async function render(): Promise<void> {
  const [settings, state, checking] = await Promise.all([loadSettings(), loadState(), isChecking()]);
  const ready = settings.serpApiKey !== '' && settings.consent && settings.watches.length > 0;
  byId('setup').hidden = ready;
  trips.hidden = !ready;
  const daily = settings.watches.filter((w) => !w.favourite);
  const favourites = settings.watches.filter((w) => w.favourite);
  checkButton.hidden = !ready || !daily.length;
  checkButton.disabled = checking;
  checkButton.textContent = checking ? '查價中…' : '立即查價';
  checkButton.title = `會用掉 ${daily.length} 次查詢額度`;
  footer.textContent = ready && daily.length ? `每天 ${settings.checkHour}:00 後自動查一次（Chrome 要開著）` : '';
  const cards = (watches: Watch[]) => watches.map((w) => card(w, state[w.id], checking));
  trips.replaceChildren(...cards(daily));
  favouriteTrips.replaceChildren(...cards(favourites));
  byId('favourites').hidden = !ready || !favourites.length;
  // Seen now, including a deal that arrived while the popup was open.
  await chrome.action.setBadgeText({ text: '' });
}

checkButton.addEventListener('click', () => {
  checkButton.textContent = '查價中…';
  check('all');
});
for (const id of ['open-options', 'start-setup']) {
  byId(id).addEventListener('click', () => void chrome.runtime.openOptionsPage());
}
chrome.storage.onChanged.addListener(() => void render());
void render();
