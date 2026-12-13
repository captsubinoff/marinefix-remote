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

/** Call a server function and return its own error message (not just "non-2xx status code"). */
export async function callFn<T = Record<string, unknown>>(name: string, body: Record<string, unknown>): Promise<{ data?: T; error?: string }> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error) return (data as { error?: string })?.error ? { error: (data as { error: string }).error } : { data: data as T };
  const ctx = (error as { context?: unknown }).context;
  if (ctx instanceof Response) {
    try { const j = await ctx.clone().json(); if (j?.error || j?.message || j?.msg) return { error: j.error || j.message || j.msg }; } catch { /* not json */ }
    if (ctx.status === 404) return { error: `The "${name}" function is not set up in Supabase yet.` };
    if (ctx.status === 401) return { error: 'Not signed in, or the function has "Verify JWT" switched on. Please sign in again.' };
    return { error: `Server error ${ctx.status}` };
  }
  if (/Failed to send a request/i.test(error.message)) return { error: `Could not reach the "${name}" function. It may not be set up in Supabase yet, or you are offline.` };
  return { error: error.message };
}
