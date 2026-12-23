import { byId, el } from './dom';
import { checkKey } from './serpapi';
import { localDay, MAX_DAILY, MAX_WATCHES, parseWatch, type WatchInput } from './settings';
import { loadSettings, saveSettings, type Message } from './storage';
import type { Settings, Watch } from './types';

const AIRPORTS: [string, string][] = [
  ['TPE', '台北（桃園）'], ['TSA', '台北（松山）'], ['KHH', '高雄'], ['RMQ', '台中'],
  ['NRT,HND', '東京（成田＋羽田）'], ['KIX', '大阪（關西）'], ['NGO', '名古屋'], ['FUK', '福岡'], ['CTS', '札幌'], ['OKA', '沖繩'], ['SDJ', '仙台'],
  ['ICN,GMP', '首爾（仁川＋金浦）'], ['PUS', '釜山'], ['HKG', '香港'], ['BKK,DMK', '曼谷'], ['SIN', '新加坡'], ['KUL', '吉隆坡'],
  ['SGN', '胡志明市'], ['HAN', '河內'], ['DAD', '峴港'], ['MNL', '馬尼拉'], ['DPS', '峇里島'],
  ['LHR', '倫敦（希斯洛）'], ['CDG', '巴黎'], ['FCO', '羅馬'], ['LAX', '洛杉磯'], ['SFO', '舊金山'], ['JFK', '紐約（JFK）'], ['SYD', '雪梨'],
];

const form = byId<HTMLFormElement>('form');
const keyInput = byId<HTMLInputElement>('api-key');
const consentInput = byId<HTMLInputElement>('consent');
const hourInput = byId<HTMLSelectElement>('hour');
const rows = byId('rows');
const addButton = byId<HTMLButtonElement>('add');

interface Row {
  root: HTMLElement;
  daily: HTMLInputElement;
  /** The id this row is saved under, if it is. */
  savedId?: string;
  error: HTMLElement;
  read(): WatchInput;
}
let current: Row[] = [];

function say(target: HTMLElement, text: string, kind: 'ok' | 'error' | '' = ''): void {
  target.textContent = text;
  target.className = `note ${kind}`;
}

function refresh(): void {
  addButton.disabled = current.length >= MAX_WATCHES;
  const daily = current.filter((row) => row.daily.checked).length;
  byId('usage').textContent =
    `每天查 ${daily} 條（最多 ${MAX_DAILY} 條），每月大約用掉 ${daily * 30} 次查詢。最愛 ${current.length - daily} 條，不會自動查價。總共最多 ${MAX_WATCHES} 條。`;
  current.forEach((row, i) => (row.root.querySelector('legend')!.textContent = `航線 ${i + 1}`));
}

function addRow(watch?: Watch): Row {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const min = localDay(tomorrow);
  const airport = (value: string, placeholder: string) => {
    const input = el('input', { type: 'text', value, placeholder, autocomplete: 'off', spellcheck: false, maxLength: 40 });
    input.setAttribute('list', 'airports');
    return input;
  };
  const from = airport(watch?.from ?? 'TPE', 'TPE');
  const to = airport(watch?.to ?? '', '例如 NRT,HND');
  const outbound = el('input', { type: 'date', value: watch?.outbound ?? '', min });
  const back = el('input', { type: 'date', value: watch?.return ?? '', min });
  const daily = el('input', {
    type: 'checkbox',
    checked: watch ? !watch.favourite : current.filter((row) => row.daily.checked).length < MAX_DAILY,
  });
  // The user's own choice, kept while a past date switches the box off.
  let wantsDaily = daily.checked;
  daily.addEventListener('change', () => {
    wantsDaily = daily.checked;
    refresh();
  });
  const departed = el('p', { className: 'muted', textContent: '出發日已到，不再查價。價格紀錄會保留，不需要時可以移除。' });
  const updateDate = () => {
    back.min = outbound.value || min;
    const past = outbound.value !== '' && outbound.value < min;
    daily.disabled = past;
    daily.checked = wantsDaily && !past;
    departed.hidden = !past || !row.savedId;
  };
  const remove = el('button', { type: 'button', className: 'plain', textContent: '移除' });
  const error = el('p', { className: 'note error' });
  error.setAttribute('role', 'alert');
  const label = (text: string, input: HTMLElement) => el('label', {}, text, input);
  const root = el(
    'fieldset',
    {},
    el('legend'),
    el('div', { className: 'grid' }, label('出發地', from), label('目的地', to), label('去程', outbound), label('回程（單程免填）', back)),
    el('label', { className: 'check daily' }, daily, '每天自動查價（取消勾選就只放在最愛）'),
    departed,
    error,
    remove,
  );
  const row: Row = {
    root,
    daily,
    savedId: watch?.id,
    error,
    read: () => ({ from: from.value, to: to.value, outbound: outbound.value, return: back.value, favourite: !daily.checked }),
  };
  outbound.addEventListener('change', () => {
    updateDate();
    refresh();
  });
  updateDate();
  remove.addEventListener('click', () => {
    current = current.filter((r) => r !== row);
    root.remove();
    refresh();
  });
  current.push(row);
  rows.append(root);
  refresh();
  return row;
}

/** Nothing may be sent to SerpApi before the user agrees. */
function hasConsent(): boolean {
  say(byId('consent-note'), consentInput.checked ? '' : '請先勾選同意，才能測試 key 和查價', 'error');
  return consentInput.checked;
}

/** Returns null, with messages next to the fields, if anything needs fixing. */
function readForm(): Settings | null {
  const watches: Watch[] = [];
  let valid = true;
  for (const row of current) {
    const result = parseWatch(row.read(), localDay(Date.now()), row.savedId);
    let problem = 'error' in result ? result.error : '';
    if ('watch' in result) {
      if (watches.some((w) => w.id === result.watch.id)) problem = '這條航線重複了';
      else if (!result.watch.favourite && watches.filter((w) => !w.favourite).length >= MAX_DAILY) {
        problem = `每天最多查 ${MAX_DAILY} 條，請取消勾選「每天自動查價」，改放在最愛`;
      } else watches.push(result.watch);
    }
    say(row.error, problem, 'error');
    if (problem) valid = false;
  }
  const serpApiKey = keyInput.value.trim();
  if (!serpApiKey) {
    say(byId('key-note'), '請填入 API key', 'error');
    valid = false;
  }
  if (!hasConsent()) valid = false;
  if (!valid) return null;
  const notify = new FormData(form).get('notify') === 'every' ? 'every' : 'deals';
  return { serpApiKey, consent: true, checkHour: Number(hourInput.value), notify, watches };
}

const send = (message: Message): Promise<{ ok: boolean; error?: string }> => chrome.runtime.sendMessage(message);

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const note = byId('save-note');
  const settings = readForm();
  if (!settings) return say(note, '還有欄位要修正，尚未儲存', 'error');
  try {
    await saveSettings(settings);
  } catch (err) {
    console.error(err);
    return say(note, '儲存失敗，請再試一次', 'error');
  }
  current.forEach((row, i) => (row.savedId = settings.watches[i]?.id)); // same order: every row was valid
  const saved = settings.watches.some((w) => !w.favourite)
    ? '已儲存。新的航線正在查第一次價格，點工具列的圖示可以看結果。'
    : settings.watches.length
      ? '已儲存到最愛。點工具列的圖示，可以隨時查一次價格。'
      : '已儲存。加入航線後才會開始查價。';
  say(note, saved, 'ok');
  // A corrected key or a new trip should show a price without waiting for tomorrow.
  send({ type: 'check', mode: 'failed' }).catch((err: unknown) => console.warn(err));
});

const testKey = byId<HTMLButtonElement>('test-key');
testKey.addEventListener('click', async () => {
  const note = byId('key-note');
  const key = keyInput.value.trim();
  if (!key) return say(note, '請先填入 API key', 'error');
  if (!hasConsent()) return;
  testKey.disabled = true;
  say(note, '測試中…');
  try {
    const { remaining } = await checkKey(key);
    say(note, remaining === undefined ? 'key 可以使用' : `key 可以使用，還剩 ${remaining.toLocaleString('en-US')} 次查詢`, 'ok');
  } catch (err) {
    say(note, err instanceof Error ? err.message.replace('，請到設定頁檢查', '') : '測試失敗', 'error');
  } finally {
    testKey.disabled = false;
  }
});

byId('show-key').addEventListener('change', (event) => {
  keyInput.type = (event.target as HTMLInputElement).checked ? 'text' : 'password';
});
byId('test-notification').addEventListener('click', async () => {
  const note = byId('notify-note');
  try {
    const { ok, error } = await send({ type: 'test-notification' });
    if (!ok) throw new Error(error);
    say(note, '已送出。沒看到的話，請檢查作業系統的通知設定是否允許 Chrome，以及有沒有開啟勿擾模式。', 'ok');
  } catch (err) {
    console.error(err);
    say(note, '通知送不出去', 'error');
  }
});
addButton.addEventListener('click', () => addRow());
consentInput.addEventListener('change', () => say(byId('consent-note'), ''));

async function start(): Promise<void> {
  byId('airports').append(...AIRPORTS.map(([value, label]) => el('option', { value, label: `${label} ${value}` })));
  hourInput.append(...Array.from({ length: 24 }, (_, h) => el('option', { value: String(h), textContent: `${String(h).padStart(2, '0')}:00` })));
  const settings = await loadSettings();
  consentInput.checked = settings.consent;
  keyInput.value = settings.serpApiKey;
  hourInput.value = String(settings.checkHour);
  form.querySelector<HTMLInputElement>(`input[name=notify][value=${settings.notify}]`)!.checked = true;
  settings.watches.forEach(addRow);
  if (!settings.watches.length) addRow();
}
start().catch((err: unknown) => {
  console.error(err);
  say(byId('save-note'), '讀不到已儲存的設定，請重新整理這個頁面', 'error');
});
