import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMe } from '../auth/AuthProvider';
import { CaseRow } from '../components/CaseRow';
import { Empty, Pager } from '../components/ui';
import { CATEGORIES, STEPS } from '../lib/constants';
import { db } from '../offline/db';
import { needsMe, statusFor, useCases, useProfiles, useVessels } from '../offline/hooks';

const PER = 20;

export function CasesPage() {
  const me = useMe();
  const r = me.role;
  const cases = useCases();
  const vessels = useVessels();
  const profiles = useProfiles();
  const payouts = useLiveQuery(() => db.payouts.toArray(), []) || [];
  const [q, setQ] = useState(''), [st, setSt] = useState(''), [cat, setCat] = useState(''), [exp, setExp] = useState(''), [page, setPage] = useState(0);
  const set = (f: (v: string) => void) => (v: string) => { f(v); setPage(0); };

  const act = cases.filter((c) => needsMe(me, c));
  const stList = r === 'expert' ? STEPS.slice(1, 9) : STEPS;
  const filtered = useMemo(() => cases.filter((c) => {
    if (st && statusFor(me, c) !== st) return false;
    if (cat && c.category !== cat) return false;
    if (exp && c.expert_id !== exp) return false;
    if (!q) return true;
    const v = r === 'expert' ? c.vessel_ref : (vessels.find((x) => x.id === c.vessel_id)?.name || '') + ' ' + (vessels.find((x) => x.id === c.vessel_id)?.imo || '');
    return `#${c.no} ${c.equipment} ${c.description} ${c.eq_type} ${v}`.toLowerCase().includes(q.toLowerCase());
  }), [cases, st, cat, exp, q, vessels, me, r]);
  const pg = Math.min(page, Math.max(0, Math.ceil(filtered.length / PER) - 1));
  const earning = (id: string) => { const p = payouts.find((x) => x.case_id === id); return r === 'expert' && p ? { amount: p.amount, currency: p.currency } : undefined; };
  const row = (c: (typeof cases)[number]) => <CaseRow key={c.id} c={c} vessels={vessels} profiles={profiles} earning={earning(c.id)} />;

  return (
    <>
      <div className="sect" style={{ marginTop: 0 }}>
        <h1>{r === 'sa' ? 'All cases' : r === 'expert' ? 'My assigned cases' : 'My cases'}</h1>
        {(r === 'ship' || r === 'manager') && <Link className="btn" to="/new">Raise a query</Link>}
      </div>
      {r === 'sa' && (
        <div className="row" style={{ marginBottom: 12 }}>
          {STEPS.map((s) => { const n = cases.filter((c) => c.status === s).length; return n ? <button key={s} className="pill" onClick={() => set(setSt)(st === s ? '' : s)} style={{ border: 0, ...(st === s ? { background: 'var(--nav)', color: '#fff' } : {}) }}>{s}: {n}</button> : null; })}
        </div>
      )}
      {act.length > 0 && <><h3 style={{ margin: '6px 0 8px' }}>Needs your action ({act.length})</h3><div className="list">{act.slice(0, 10).map(row)}</div></>}
      <h3 style={{ margin: '18px 0 8px' }}>All {r === 'sa' ? '' : 'my '}cases</h3>
      <div className="row" style={{ marginBottom: 12 }}>
        <input type="search" value={q} onChange={(e) => set(setQ)(e.target.value)} placeholder={`Search case no, equipment${r === 'expert' ? '' : ', vessel, IMO'}`} aria-label="Search cases" style={{ flex: '1 1 220px' }} />
        <select value={st} onChange={(e) => set(setSt)(e.target.value)} style={{ width: 'auto' }} aria-label="Status"><option value="">All statuses</option>{stList.map((x) => <option key={x}>{x}</option>)}</select>
        <select value={cat} onChange={(e) => set(setCat)(e.target.value)} style={{ width: 'auto' }} aria-label="Category"><option value="">All categories</option>{CATEGORIES.map((x) => <option key={x}>{x}</option>)}</select>
        {r === 'sa' && <select value={exp} onChange={(e) => set(setExp)(e.target.value)} style={{ width: 'auto' }} aria-label="Expert"><option value="">All experts</option>{profiles.filter((p) => p.role === 'expert').map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select>}
      </div>
      <div className="list">{filtered.slice(pg * PER, pg * PER + PER).map(row)}{!filtered.length && <Empty>No cases match.</Empty>}</div>
      <Pager total={filtered.length} page={pg} per={PER} set={setPage} />
    </>
  );
}
