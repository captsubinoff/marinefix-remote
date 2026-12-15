// "Install app": put MarineFix Remote on the home screen / desktop like a normal app.
// Chrome, Edge and Samsung Internet (Android, Windows, Mac, ChromeOS) give us an install prompt.
// iPhone/iPad Safari has none, so we show the Share > Add to Home Screen steps instead.
import { useSyncExternalStore } from 'react';

interface BIPEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

const KEY_INSTALLED = 'mf.installed', KEY_DISMISSED = 'mf.install.dismissed';
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

let deferred: BIPEvent | null = null;
let version = 0;
const subs = new Set<() => void>();
const bump = () => { version++; subs.forEach((f) => f()); };

/** Running as the installed app (opened from the icon), not in a browser tab. */
export const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.matchMedia?.('(display-mode: window-controls-overlay)').matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true;

const ua = navigator.userAgent;
/** iPhone/iPad (iPadOS reports itself as a Mac with touch). */
/** iPad (iPadOS reports itself as a Mac with touch). */
export const isIPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
/** Chrome/Edge/Firefox on iPhone: their Share button sits in the address bar at the top. */
export const isIOSOtherBrowser = /CriOS|EdgiOS|FxiOS/.test(ua);
export const isIOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);

if (isStandalone()) put(KEY_INSTALLED, '1');
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();                 // we show our own button instead of the browser's mini bar
  deferred = e as BIPEvent;
  try { localStorage.removeItem(KEY_INSTALLED); } catch { /* the browser says it's not installed (any more) */ }
  bump();
});
window.addEventListener('appinstalled', () => { deferred = null; put(KEY_INSTALLED, '1'); bump(); });

export type InstallState = 'installed' | 'prompt' | 'ios' | 'unavailable';

export function installState(): InstallState {
  if (isStandalone() || get(KEY_INSTALLED) === '1') return 'installed';
  if (deferred) return 'prompt';
  if (isIOS) return 'ios';
  return 'unavailable';
}

/** Show the browser's install dialog. Returns true if the person accepted. */
export async function install(): Promise<boolean> {
  if (!deferred) return false;
  const e = deferred;
  await e.prompt();
  const { outcome } = await e.userChoice;
  deferred = null;
  if (outcome === 'accepted') put(KEY_INSTALLED, '1');
  bump();
  return outcome === 'accepted';
}

export const dismissed = () => get(KEY_DISMISSED) === '1';
export function dismiss() { put(KEY_DISMISSED, '1'); bump(); }
/** For iPhone/iPad, where we can't detect it: the person tells us it's added. */
export function markInstalled() { put(KEY_INSTALLED, '1'); bump(); }

export function useInstall() {
  useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => version);
  return { state: installState(), dismissed: dismissed() };
}
