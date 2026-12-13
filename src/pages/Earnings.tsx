import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { useMe } from '../auth/AuthProvider';
import { Empty } from '../components/ui';
import { money } from '../lib/format';
import { db } from '../offline/db';
import { isResolved, useCases } from '../offline/hooks';

const PAYL: Record<string, string> = { Pending: 'Due to you', Sent: 'Sent, please confirm', Settled: 'Settled' };

/** Expert: what they have earned per case. Never shows invoices or client payment details. */
export function EarningsPage() {
  const me = useMe();
  const cases = useCases().filter((c) => c.expert_id === me.id && isResolved(c));
  const payouts = useLiveQuery(() => db.payouts.where('expert_id').equals(me.id).toArray(), [me.id]) || [];
  const cur = payouts[0]?.currency || 'USD';
  const sum = (s: string) => payouts.filter((p) => p.status === s).reduce((t, p) => t + +p.amount, 0);
  return (
    <>
      <h1>Earnings</h1>
      <div className="kpis" style={{ margin: '12px 0' }}>
        <div className="card"><span className="sm mute">Due to you</span><b>{money(sum('Pending') + sum('Sent'), cur)}</b></div>
        <div className="card"><span className="sm mute">Settled</span><b>{money(sum('Settled'), cur)}</b></div>
        <div className="card"><span className="sm mute">Resolved cases</span><b>{cases.length}</b></div>
      </div>
      <div className="list">
        {cases.map((c) => { const p = payouts.find((x) => x.case_id === c.id); return (
          <Link key={c.id} to={`/case/${c.no}`} className="case"><div className="t"><b>#{c.no}</b><span>{c.category}</span>
            <span className={`pill ${p?.status === 'Settled' ? 'p-ok' : ''}`}>{p ? PAYL[p.status] : 'Awaiting client payment'}</span>
            <span style={{ marginInlineStart: 'auto' }}>{p ? money(p.amount, p.currency) : '–'}</span></div><h3>{c.equipment}</h3></Link>); })}
        {!cases.length && <Empty>No resolved cases yet.</Empty>}
      </div>
    </>
  );
}
