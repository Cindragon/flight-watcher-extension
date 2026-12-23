import { seal, unseal } from './seal';
import { readSettings } from './settings';
import type { Mode } from './checker';
import type { Settings, State } from './types';

// The options page is the only writer of `settings`, the service worker the
// only writer of `state`, so neither can overwrite the other's changes.

export async function loadSettings(): Promise<Settings> {
  return readSettings(await unseal((await chrome.storage.local.get('settings')).settings));
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set({ settings: await seal(settings) });
}

export async function loadState(): Promise<State> {
  const state = await unseal((await chrome.storage.local.get('state')).state);
  return state && typeof state === 'object' ? (state as State) : {};
}

export async function saveState(state: State): Promise<void> {
  await chrome.storage.local.set({ state: await seal(state) });
}

const STALE_MS = 6 * 60 * 1000;

/** Kept for the browser session only, and ignored if the worker died mid-run. */
export async function setChecking(on: boolean): Promise<void> {
  await chrome.storage.session.set({ checkingSince: on ? Date.now() : 0 });
}

export async function isChecking(): Promise<boolean> {
  const { checkingSince } = await chrome.storage.session.get('checkingSince');
  return typeof checkingSince === 'number' && Date.now() - checkingSince < STALE_MS;
}

export type Message = { type: 'check'; mode: Mode } | { type: 'test-notification' };
