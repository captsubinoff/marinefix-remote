import { useEffect, useState, type FormEvent } from 'react';
import { useMe } from '../auth/AuthProvider';
import { Empty, toast } from '../components/ui';
import { CURRENCIES } from '../lib/constants';
import { pullAll, rpc } from '../offline/sync';
import { useSettings } from '../offline/hooks';
import { generateVapidKeys } from '../lib/push';

const SELLER: [string, string][] = [['name', 'Business name'], ['a1', 'Address line 1'], ['a2', 'City, state, PIN'], ['gstin', 'GSTIN'], ['pan', 'PAN'], ['tel', 'Phone'], ['email', 'Email'], ['bank', 'Bank and branch'], ['acname', 'Account name'], ['acno', 'Account number'], ['ifsc', 'IFSC'], ['swift', 'SWIFT'], ['upi', 'UPI ID'], ['lut', 'LUT ARN'], ['sign', 'Authorised signatory'], ['city', 'Jurisdiction city'], ['tagline', 'Invoice tagline']];

/** Super admin: rates, expert share, tax and invoice header. */
export function SettingsPage() {
  const me = useMe();
  const s = useSettings();
  const [v, setV] = useState(s);
  useEffect(() => setV(s), [s]);
  if (me.role !== 'sa') return <Empty>Super admin only.</Empty>;
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const r = await rpc('save_settings', { p_rate: +v.rate, p_share: +v.share, p_currency: v.currency, p_gst: +v.gst, p_prefix: v.inv_prefix, p_seller: v.seller }, 'Settings');
    toast(r.ok ? 'Settings saved' : r.error); if (r.ok) await pullAll();
  };
  const num = (k: 'rate' | 'share' | 'gst', label: string) => <label>{label}<input type="number" step="0.01" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value as unknown as number })} /></label>;
  return (
    <form onSubmit={save} style={{ display: 'grid', gap: 14 }}>
      <h1>Settings</h1>
      <div className="card"><h3>Rates</h3><div className="grid2">
        {num('rate', 'Hourly rate')}{num('share', 'Expert share %')}{num('gst', 'GST rate %')}
        <label>Currency<select value={v.currency} onChange={(e) => setV({ ...v, currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Invoice number prefix<input value={v.inv_prefix} onChange={(e) => setV({ ...v, inv_prefix: e.target.value })} /></label>
      </div></div>
      <div className="card"><h3>Invoice header and bank details</h3><div className="grid2">
        {SELLER.map(([k, l]) => <label key={k}>{l}<input value={v.seller?.[k] || ''} onChange={(e) => setV({ ...v, seller: { ...v.seller, [k]: e.target.value } })} /></label>)}
      </div></div>
      <button className="btn">Save settings</button>
      <PushKeys />
    </form>
  );
}

/** One-time setup helper: makes the key pair that push notifications need. */
function PushKeys() {
  const [k, setK] = useState<{ publicKey: string; privateKey: string } | null>(null);
  const copy = (t: string) => navigator.clipboard.writeText(t).then(() => toast('Copied'));
  const row = (label: string, v: string, note: string) => (
    <div style={{ display: 'grid', gap: 4 }}><b className="sm">{label}</b><code style={{ overflowWrap: 'anywhere', fontSize: 13 }}>{v}</code>
      <div className="row"><button type="button" className="btn gh sm" onClick={() => copy(v)}>Copy</button><span className="sm mute">{note}</span></div></div>
  );
  return (
    <div className="card"><h3>Push notification keys (one-time setup)</h3>
      <p className="sm" style={{ margin: '4px 0 8px' }}>Only needed once, when switching on push alerts. The keys are made on this device and are not saved by the app.</p>
      {!k ? <button type="button" className="btn b2" onClick={async () => setK(await generateVapidKeys())}>Make push keys</button> : (
        <div style={{ display: 'grid', gap: 12 }}>
          {row('Public key', k.publicKey, 'goes in Supabase (VAPID_PUBLIC_KEY) and in Vercel (VITE_VAPID_PUBLIC_KEY)')}
          {row('Private key', k.privateKey, 'goes in Supabase only (VAPID_PRIVATE_KEY). Never share it.')}
        </div>
      )}
    </div>
  );
}
