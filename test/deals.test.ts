import { expect, it } from 'vitest';
import { judge, percentile } from '../src/deals';

const DAY = 86_400_000;
const history = Array.from({ length: 14 }, (_, i) => 8000 + i * 100);

it('interpolates percentiles like Excel', () => {
  expect(percentile([5], 10)).toBe(5);
  expect(percentile([1, 2, 3, 4], 50)).toBe(2.5);
  expect(percentile(history, 10)).toBeCloseTo(8130);
});

it('uses its own history once there are 14 days of it', () => {
  expect(judge({ price: 8130 }, history, undefined, 0)).toMatchObject({ deal: true, alert: true });
  expect(judge({ price: 8200, priceLevel: 'low' }, history, undefined, 0)).toMatchObject({ deal: false, alert: false });
});

it("relies on Google's verdict before that", () => {
  expect(judge({ price: 1, priceLevel: 'typical' }, history.slice(1), undefined, 0)).toMatchObject({ deal: false, reason: '累積價格中（第 14 天，需要 14 天）' });
  expect(judge({ price: 9e9, priceLevel: 'low' }, [], undefined, 0)).toMatchObject({ deal: true, alert: true });
});

it('repeats an alert only for a lower price or after a week', () => {
  const at = (price: number, last: number, days: number) => judge({ price }, history, { price: last, at: 0 }, days * DAY).alert;
  expect(at(8000, 7900, 1)).toBe(false);
  expect(at(8000, 8000, 1)).toBe(false);
  expect(at(7800, 7900, 1)).toBe(true);
  expect(at(8000, 7900, 7)).toBe(true);
});
