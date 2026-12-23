/**
 * Encrypts what the extension saves (AES-GCM). The key cannot be exported by
 * scripts and stays in IndexedDB, so storage holds no readable data. It does
 * not protect against someone who can use this Chrome profile.
 */
export interface Sealed {
  iv: string;
  data: string;
}

const STORE = 'keys';
const KEY_ID = 'main';

const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export function isSealed(raw: unknown): raw is Sealed {
  const s = raw as Sealed | null;
  return typeof s === 'object' && s !== null && typeof s.iv === 'string' && typeof s.data === 'string';
}

export const newKey = (): Promise<CryptoKey> =>
  crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

export async function encrypt(key: CryptoKey, value: unknown): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12)); // must never repeat for one key
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(value)));
  return { iv: toBase64(iv), data: toBase64(new Uint8Array(data)) };
}

/** Undefined if the data was damaged or belongs to another key. */
export async function decrypt(key: CryptoKey, sealed: Sealed): Promise<unknown> {
  try {
    const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(sealed.iv) }, key, fromBase64(sealed.data));
    return JSON.parse(new TextDecoder().decode(data));
  } catch {
    console.error('Saved data could not be decrypted');
    return undefined;
  }
}

const result = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

async function withKeys<T>(use: (keys: IDBObjectStore) => Promise<T>): Promise<T> {
  const opening = indexedDB.open('seal', 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
  const db = await result(opening);
  try {
    return await use(db.transaction(STORE, 'readwrite').objectStore(STORE));
  } finally {
    db.close();
  }
}

export async function seal(value: unknown): Promise<Sealed> {
  const fresh = await newKey(); // made first: a transaction does not wait for it
  // The settings page and the service worker may both get here first; one key wins.
  const key = await withKeys(async (keys) => {
    const saved = await result<CryptoKey | undefined>(keys.get(KEY_ID));
    if (saved) return saved;
    await result(keys.put(fresh, KEY_ID));
    return fresh;
  });
  return encrypt(key, value);
}

/** Data saved by versions before 1.0.0 is not sealed and is returned as it is. */
export async function unseal(raw: unknown): Promise<unknown> {
  if (!isSealed(raw)) return raw;
  const key = await withKeys((keys) => result<CryptoKey | undefined>(keys.get(KEY_ID)));
  return key ? decrypt(key, raw) : undefined;
}
