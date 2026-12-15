import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useAuth, useMe } from '../auth/AuthProvider';
import { InstallCard } from '../components/Install';
import { toast } from '../components/ui';
import { ROLE_LABEL } from '../lib/constants';
import { fmtT } from '../lib/format';
import { enablePush } from '../lib/push';
import { supabase } from '../lib/supabase';
import { db } from '../offline/db';
import { useOutbox } from '../offline/hooks';
import { flush, pullAll, resetCursors } from '../offline/sync';

export function AccountPage() {
  const me = useMe();
  const auth = useAuth();
  const out = useOutbox();
  const last = useLiveQuery(() => db.meta.get('lastSync'), []);
  const [pw, setPw] = useState('');
  const changePw = async () => {
    if (pw.length < 8) return toast('Use at least 8 characters');
    const { error } = await supabase.auth.updateUser({ password: pw });
    toast(error ? error.message : 'Password changed'); setPw('');
  };
  return (
    <div style={{ display: 'grid', gap: 14, maxWidth: 720 }}>
      <h1>Account</h1>
      <div className="card"><div className="kv"><div><span>Name</span>{me.full_name}</div><div><span>Role</span>{ROLE_LABEL[me.role]}</div>{me.category && <div><span>Category</span>{me.category}</div>}<div><span>Email</span>{auth.kind === 'ready' ? auth.session.user.email : ''}</div></div></div>
      <div className="card"><h3>Notifications</h3>
        <p className="sm" style={{ margin: '4px 0 8px' }}>Get an alert on this phone, tablet or computer when something needs you, even when the app is closed.</p>
        <button className="btn b2" onClick={async () => toast(await enablePush(me.id))}>Turn on notifications</button></div>
      <InstallCard />
      <div className="card"><h3>Sync</h3>
        <p className="sm" style={{ margin: '4px 0 8px' }}>Last synced {last ? fmtT(last.value as number) : 'never'}. {out.filter((o) => !o.error).length} changes waiting to send.</p>
        {out.some((o) => o.error) && <><p className="sm" style={{ color: 'var(--red)', margin: 0 }}>These were refused by the server:</p>
          <ul className="sm outbox">{out.filter((o) => o.error).map((o) => <li key={o.id}>{o.label}: {o.error} <button className="btn gh sm" onClick={() => db.outbox.delete(o.id)}>Dismiss</button></li>)}</ul></>}
        <div className="row"><button className="btn gh" onClick={async () => { await flush(); await resetCursors(); await pullAll().then(() => toast('Up to date'), () => toast('No connection')); }}>Sync now</button></div></div>
      <div className="card"><h3>Password</h3><div className="row"><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password" aria-label="New password" style={{ flex: 1 }} /><button className="btn gh" onClick={changePw}>Change</button></div></div>
      <button className="btn gh" onClick={() => { if (!out.length || confirm('Some changes have not been sent yet. Signing out deletes them. Sign out anyway?')) void auth.signOut(); }}>Sign out</button>
    </div>
  );
}
