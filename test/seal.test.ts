import { expect, it, vi } from 'vitest';
import { decrypt, encrypt, isSealed, newKey, unseal } from '../src/seal';

const settings = { serpApiKey: 'secret-key', watches: [{ to: 'KIX', note: '大阪' }] };

it('gives back what was sealed, and hides it in between', async () => {
  const key = await newKey();
  const sealed = await encrypt(key, settings);
  expect(isSealed(sealed)).toBe(true);
  expect(atob(sealed.data)).not.toContain('secret-key');
  expect(await decrypt(key, sealed)).toEqual(settings);
});

it('never seals the same value the same way twice', async () => {
  const key = await newKey();
  expect(await encrypt(key, settings)).not.toEqual(await encrypt(key, settings));
});

it('returns nothing for another key or damaged data', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const key = await newKey();
  const sealed = await encrypt(key, settings);
  expect(await decrypt(await newKey(), sealed)).toBeUndefined();
  expect(await decrypt(key, { ...sealed, data: '%%%' })).toBeUndefined();
  expect(await decrypt(key, { ...sealed, data: '' })).toBeUndefined();
});

it('does not let scripts export the key', async () => {
  await expect(crypto.subtle.exportKey('raw', await newKey())).rejects.toThrow();
});

it.each([undefined, null, {}, { serpApiKey: 'k' }])('passes on unsealed data: %j', async (raw) => {
  expect(await unseal(raw)).toEqual(raw);
});
