import { useEffect, useState, type FormEvent } from 'react';
import { useMe } from '../auth/AuthProvider';
import { Empty, toast } from '../components/ui';
import { CURRENCIES } from '../lib/constants';
import { pullAll, rpc } from '../offline/sync';
import { useSettings } from '../offline/hooks';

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
    </form>
  );
}
