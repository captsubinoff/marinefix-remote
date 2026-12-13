import { Link } from 'react-router-dom';
import { useMe } from '../auth/AuthProvider';
import { fmtT, money } from '../lib/format';
import type { Case, Profile, Vessel } from '../lib/types';
import { needsMe, statusFor, vesselLabel } from '../offline/hooks';

export function CaseRow({ c, vessels, profiles, earning }: { c: Case; vessels: Vessel[]; profiles: Profile[]; earning?: { amount: number; currency: string } }) {
  const me = useMe();
  const act = needsMe(me, c);
  const st = statusFor(me, c);
  const expert = me.role === 'sa' && c.expert_id ? profiles.find((p) => p.id === c.expert_id)?.full_name : null;
  const inner = (
    <>
      <div className="t">
        <b style={{ color: 'var(--ink)' }}>{c.no ? `#${c.no}` : 'New'}</b>
        <span className={`pill ${act ? 'p-new' : st === 'Paid' || st === 'Invoiced' ? 'p-ok' : ''}`}>{c._pending ? 'Waiting to send' : st}</span>
        {earning && <span className="pill p-ok">Earning {money(earning.amount, earning.currency)}</span>}
        {expert && <span>{expert}</span>}
        <span>{c.category}</span>
        <span>{vesselLabel(me, c, vessels)}</span>
        {act && <b style={{ color: 'var(--red)' }}>Action needed</b>}
        <span style={{ marginInlineStart: 'auto' }}>{fmtT(c.updated_at)}</span>
      </div>
      <h3>{c.equipment}: {c.description.slice(0, 90)}{c.description.length > 90 ? '…' : ''}</h3>
    </>
  );
  return c.no ? <Link className="case" to={`/case/${c.no}`}>{inner}</Link> : <div className="case">{inner}</div>;
}
