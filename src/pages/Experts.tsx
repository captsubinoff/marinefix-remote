import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMe } from '../auth/AuthProvider';
import { Empty, toast } from '../components/ui';
import { CATEGORIES } from '../lib/constants';
import { money } from '../lib/format';
import { supabase } from '../lib/supabase';
import { db } from '../offline/db';
import { useCases, useProfiles } from '../offline/hooks';
import { pullAll, rpc } from '../offline/sync';

/** Super admin: invite experts, suspend or reactivate them, and track what each is owed. */
export function ExpertsPage() {
  const me = useMe();
  const experts = useProfiles().filter((p) => p.role === 'expert');
  const contacts = useLiveQuery(() => db.contacts.toArray(), []) || [];
  const payouts = useLiveQuery(() => db.payouts.toArray(), []) || [];
  const cases = useCases();
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (me.role !== 'sa') return <Empty>Super admin only.</Empty>;

  const invite = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form);
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('invite-expert', { body: Object.fromEntries(f) });
    setBusy(false);
    if (error || data?.error) return toast(`Not invited: ${data?.error || error?.message}`);
    form.reset(); toast('Invitation email sent'); await pullAll();
  };
  const setStatus = async (id: string, s: string) => {
    if (s === 'active' && !confirm('Reactivate this expert? They will see their assigned cases again.')) return;
    const r = await rpc('set_account_status', { p_user: id, p_status: s }, 'Account status');
    toast(r.ok ? `Expert ${s}` : r.error); if (r.ok) await pullAll();
  };

  return (
    <>
      <h1>Experts</h1>
      <form className="card" onSubmit={invite} style={{ display: 'grid', gap: 10, margin: '12px 0' }}>
        <h3>Invite an expert</h3>
        <div className="grid2">
          <label>Name<input name="name" required /></label>
          <label>Category<select name="category">{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label>Email<input name="email" type="email" required /></label>
          <label>Phone<input name="phone" /></label>
        </div>
        <button className="btn" disabled={busy}>Send invitation</button>
        <p className="sm mute" style={{ margin: 0 }}>The expert gets an email to set their password. They only ever see the cases you assign them, with the vessel hidden.</p>
      </form>
      <div className="list">
        {experts.map((p) => {
          const ct = contacts.find((x) => x.id === p.id);
          const mine = payouts.filter((x) => x.expert_id === p.id);
          const due = mine.filter((x) => x.status !== 'Settled').reduce((s, x) => s + +x.amount, 0);
          const paid = mine.filter((x) => x.status === 'Settled').reduce((s, x) => s + +x.amount, 0);
          const cur = mine[0]?.currency || 'USD';
          return (
            <div className="card" key={p.id}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <button className="btn gh" style={{ border: 0, padding: 0, textAlign: 'start' }} onClick={() => setOpen(open === p.id ? null : p.id)}>
                  <b>{p.full_name}</b> <span className="pill">{p.category}</span> <span className={`pill ${p.status === 'active' && p.availability === 'Active' ? 'p-ok' : ''}`}>{p.status === 'active' ? p.availability : p.status}</span>
                  <br /><span className="sm mute">{ct?.email} · {ct?.phone} · due {money(due, cur)} · paid {money(paid, cur)}</span>
                </button>
                <div className="row">
                  {ct?.phone && <a className="btn gh sm" href={`tel:${ct.phone.replace(/\s/g, '')}`}>Call</a>}
                  {p.status === 'active' ? <button className="btn gh sm" onClick={() => setStatus(p.id, 'suspended')}>Suspend</button>
                    : <button className="btn sm" onClick={() => setStatus(p.id, 'active')}>Reactivate</button>}
                  {p.status !== 'disabled' && <button className="btn gh sm" onClick={() => confirm('Disable this account?') && setStatus(p.id, 'disabled')}>Disable</button>}
                </div>
              </div>
              {open === p.id && (
                <div className="scroll" style={{ marginTop: 8 }}><table className="lines"><thead><tr><th>Case</th><th>Status</th><th>Share</th><th>Payout</th></tr></thead><tbody>
                  {cases.filter((c) => c.expert_id === p.id).map((c) => { const po = mine.find((x) => x.case_id === c.id); return (
                    <tr key={c.id}><td><Link to={`/case/${c.no}`}>#{c.no}</Link> {c.equipment}</td><td>{c.status}</td><td>{po ? money(po.amount, po.currency) : '–'}</td><td>{po?.status || (c.status === 'Invoiced' ? 'Awaiting client payment' : '–')}</td></tr>); })}
                </tbody></table></div>
              )}
            </div>
          );
        })}
        {!experts.length && <Empty>No experts yet. Invite your first expert above.</Empty>}
      </div>
    </>
  );
}
