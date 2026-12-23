import { byId, el } from './dom';
import { dates, money, route, shortDate } from './format';
import { googleFlightsUrl } from './serpapi';
import { localDay } from './settings';
import { isChecking, loadSettings, loadState, type Message } from './storage';
import type { Watch, WatchState } from './types';

const trips = byId('trips');
const checkButton = byId<HTMLButtonElement>('check');
const footer = byId('footer');

function when(at: number): string {
  const time = new Date(at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });
  const day = localDay(at);
  return `${day === localDay(Date.now()) ? '今天' : shortDate(day)} ${time}`;
}

function card(watch: Watch, state: WatchState | undefined, checking: boolean): HTMLElement {
  const departed = watch.outbound <= localDay(Date.now());
  const latest = state?.latest;
  const lowest = state?.points.length ? Math.min(...state.points.map((p) => p.price)) : undefined;
  let status = '還沒查過價格';
  if (departed) status = '出發日已到，不再查價';
  else if (state?.error) status = `上次查價失敗：${state.error}`;
  else if (state?.noFlights) status = '上次沒有查到航班';
  else if (latest) status = latest.reason;
  else if (checking) status = '正在查價…';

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
    el('a', { href: googleFlightsUrl(watch), target: '_blank', rel: 'noopener noreferrer', textContent: '在 Google Flights 查看' }),
  );
}

async function render(): Promise<void> {
  const [settings, state, checking] = await Promise.all([loadSettings(), loadState(), isChecking()]);
  const ready = settings.serpApiKey !== '' && settings.consent && settings.watches.length > 0;
  byId('setup').hidden = ready;
  trips.hidden = !ready;
  checkButton.hidden = !ready;
  checkButton.disabled = checking;
  checkButton.textContent = checking ? '查價中…' : '立即查價';
  checkButton.title = `會用掉 ${settings.watches.length} 次查詢額度`;
  footer.textContent = ready ? `每天 ${settings.checkHour}:00 後自動查一次（Chrome 要開著）` : '';
  trips.replaceChildren(...settings.watches.map((w) => card(w, state[w.id], checking)));
  // Seen now, including a deal that arrived while the popup was open.
  await chrome.action.setBadgeText({ text: '' });
}

checkButton.addEventListener('click', () => {
  checkButton.disabled = true;
  checkButton.textContent = '查價中…';
  const message: Message = { type: 'check', mode: 'all' };
  void chrome.runtime.sendMessage(message).catch((err: unknown) => console.warn(err)).finally(render);
});
for (const id of ['open-options', 'start-setup']) {
  byId(id).addEventListener('click', () => void chrome.runtime.openOptionsPage());
}
chrome.storage.onChanged.addListener(() => void render());
void render();
