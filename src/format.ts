import { CURRENCY } from './settings';
import type { Watch } from './types';

export const money = (amount: number): string => `${CURRENCY} ${Math.round(amount).toLocaleString('en-US')}`;
export const route = (w: Watch): string => `${w.from.replaceAll(',', '/')} ${w.return ? '⇄' : '→'} ${w.to.replaceAll(',', '/')}`;
export const shortDate = (day: string): string => day.slice(5).replace('-', '/').replace(/^0/, '').replace('/0', '/');
export const dates = (w: Watch): string =>
  w.return ? `${w.outbound.slice(0, 4)}/${shortDate(w.outbound)} – ${shortDate(w.return)}` : `${w.outbound.slice(0, 4)}/${shortDate(w.outbound)} 單程`;
