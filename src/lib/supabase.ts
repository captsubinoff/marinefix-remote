import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** True once the hosting settings contain the Supabase project address and public key. */
export const configured = !!(url && key);

/** "Remember me": on (default) keeps the sign-in on this device; off forgets it when the browser closes. */
export const remember = {
  get on() { try { return localStorage.getItem('mf.remember') !== '0'; } catch { return true; } },
  set(on: boolean, email: string) {
    try {
      localStorage.setItem('mf.remember', on ? '1' : '0');
      if (on) localStorage.setItem('mf.email', email); else localStorage.removeItem('mf.email');
    } catch { /* private mode */ }
  },
  get email() { try { return localStorage.getItem('mf.email') || ''; } catch { return ''; } },
};
const store = () => (remember.on ? localStorage : sessionStorage);
const authStorage = {
  getItem: (k: string) => store().getItem(k),
  setItem: (k: string, v: string) => store().setItem(k, v),
  removeItem: (k: string) => { localStorage.removeItem(k); sessionStorage.removeItem(k); },
};

export const supabase = createClient(url || 'http://localhost:54321', key || 'missing-key', {
  auth: { storage: authStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  realtime: { params: { eventsPerSecond: 10 } },
});

/** Turn a database error into a sentence for the person using the app. */
export function errText(e: unknown): string {
  const m = (e as { message?: string })?.message || String(e);
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'No connection. Saved on this device and will send when online.';
  return m;
}
