import type { Session } from '@supabase/supabase-js';
import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';
import { clearLocal, db } from '../offline/db';
import { pullAll, startAutoFlush, startRealtime, stopRealtime } from '../offline/sync';
import { bell } from '../lib/bell';
import { toast } from '../components/ui';

type State =
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  | { kind: 'noProfile'; session: Session }          // signed up, not yet registered or joined
  | { kind: 'error'; session: Session; message: string }   // could not load the account
  | { kind: 'ready'; session: Session; me: Profile };

const Ctx = createContext<State & { signOut: () => Promise<void>; refresh: () => Promise<void> }>({
  kind: 'loading', signOut: async () => {}, refresh: async () => {},
});
export const useAuth = () => useContext(Ctx);
/** The signed-in user's profile. Only use inside screens shown when ready. */
export const useMe = () => {
  const a = useAuth();
  if (a.kind !== 'ready') throw new Error('Not signed in');
  return a.me;
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [checked, setChecked] = useState(false);
  const [loadError, setLoadError] = useState('');
  const uid = session?.user.id;
  const me = useLiveQuery(() => (uid ? db.profiles.get(uid) : undefined), [uid]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const refresh = async () => {
    if (!uid) return;
    try {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
      if (error && navigator.onLine) { setLoadError(error.message); setChecked(true); return; }
      setLoadError('');
      if (data) await db.profiles.put(data);
      else await db.profiles.delete(uid);
      await pullAll();
    } catch { /* offline: keep what is on the device */ }
    setChecked(true);
  };

  useEffect(() => {
    if (!uid) { setChecked(true); return; }
    setChecked(false);
    void refresh();
    const stop = startAutoFlush();
    startRealtime((text) => {
      bell();
      toast(text);
      if (document.visibilityState !== 'visible' && 'Notification' in window && Notification.permission === 'granted') {
        navigator.serviceWorker?.ready.then((r) => r.showNotification('MarineFix Remote', { body: text, icon: '/icon-192.png' }));
      }
    });
    return () => { stop(); stopRealtime(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  const signOut = async () => {
    stopRealtime();
    await clearLocal();
    await supabase.auth.signOut();
  };

  let state: State;
  if (session === undefined) state = { kind: 'loading' };
  else if (!session) state = { kind: 'signedOut' };
  else if (me) state = { kind: 'ready', session, me };
  else if (!checked) state = { kind: 'loading' };
  else if (loadError) state = { kind: 'error', session, message: loadError };
  else state = { kind: 'noProfile', session };

  return <Ctx.Provider value={{ ...state, signOut, refresh }}>{children}</Ctx.Provider>;
}
