import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMe } from '../auth/AuthProvider';
import { Empty, Pager, toast } from '../components/ui';
import { fmtD } from '../lib/format';
import { isResolved, useCases, useCompanies, useProfiles, useVessels } from '../offline/hooks';
import { db } from '../offline/db';
import { pullAll, resetCursors, rpc } from '../offline/sync';

const PER = 15;

/** Super admin: companies -> their vessels -> each vessel's cases. Approve, reject, transfer. */
export function CompaniesPage() {
  const me = useMe();
  const companies = useCompanies();
  const vessels = useVessels();
  const cases = useCases();
  const profiles = useProfiles();
  const [q, setQ] = useState(''), [st, setSt] = useState(''), [page, setPage] = useState(0);
  const [openCo, setOpenCo] = useState<string | null>(null), [openV, setOpenV] = useState<string | null>(null), [vf, setVf] = useState<'open' | 'solved' | 'all'>('open');
  if (me.role !== 'sa') return <Empty>Super admin only.</Empty>;

  const list = companies.filter((c) => (!st || c.status === st) && (!q || `${c.name} ${vessels.filter((v) => v.company_id === c.id).map((v) => v.name + ' ' + v.imo).join(' ')}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (a.status === 'Pending' ? -1 : 0) - (b.status === 'Pending' ? -1 : 0) || a.name.localeCompare(b.name));
  const pg = Math.min(page, Math.max(0, Math.ceil(list.length / PER) - 1));
  const setStatus = async (id: string, s: string) => { const r = await rpc('set_company_status', { p_company: id, p_status: s }, 'Company status'); toast(r.ok ? `Company ${s.toLowerCase()}` : r.error); if (r.ok) await pullAll(); };
  const disable = (co: { id: string; name: string }) =>
    confirm(`Disable ${co.name}?\n\nIts manager and crew are suspended and cannot work in the app. All cases, invoices and history are kept. You can Approve it again later.`) && setStatus(co.id, 'Disabled');
  const remove = async (co: { id: string; name: string }) => {
    if (!confirm(`Delete ${co.name} permanently?\n\nIts vessels are removed and its manager and crew must register again. This cannot be undone.`)) return;
    const r = await rpc('delete_company', { p_company: co.id }, 'Delete company');
    if (!r.ok) return toast(r.error);
    const vids = (await db.vessels.where('company_id').equals(co.id).toArray()).map((v) => v.id);
    await db.transaction('rw', db.companies, db.vessels, db.profiles, async () => {
      await db.profiles.where('company_id').equals(co.id).delete();
      if (vids.length) await db.profiles.where('vessel_id').anyOf(vids).delete();
      await db.vessels.where('company_id').equals(co.id).delete();
      await db.companies.delete(co.id);
    });
    toast(`${co.name} deleted`);
  };
  const transfer = async (vid: string, name: string) => {
    const to = prompt('Transfer to which company? Type its exact name.');
    const co = companies.find((c) => c.name.toLowerCase() === (to || '').trim().toLowerCase());
    if (!to) return; if (!co) return toast('No company with that name');
    const r = await rpc('transfer_vessel', { p_vessel: vid, p_company: co.id, p_name: name }, 'Transfer vessel');
    toast(r.ok ? `Moved to ${co.name}. Crew must rejoin with the new code.` : r.error);
    if (r.ok) { await resetCursors(); await pullAll(); }
  };

  return (
    <>
      <h1>Companies and vessels</h1>
      <div className="row" style={{ margin: '12px 0' }}>
        <input type="search" placeholder="Search company, vessel or IMO" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} style={{ flex: '1 1 220px' }} aria-label="Search" />
        <select value={st} onChange={(e) => { setSt(e.target.value); setPage(0); }} style={{ width: 'auto' }} aria-label="Status"><option value="">All statuses</option><option>Pending</option><option>Approved</option><option>Rejected</option><option>Disabled</option></select>
      </div>
      <div className="list">
        {list.slice(pg * PER, pg * PER + PER).map((co) => {
          const vs = vessels.filter((v) => v.company_id === co.id);
          const mgr = profiles.find((p) => p.role === 'manager' && p.company_id === co.id);
          return (
            <div className="card" key={co.id}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <button className="btn gh" style={{ border: 0, padding: 0, textAlign: 'start' }} onClick={() => setOpenCo(openCo === co.id ? null : co.id)}>
                  <b style={{ fontSize: 18 }}>{co.name}</b> <span className={`pill ${co.status === 'Approved' ? 'p-ok' : co.status === 'Pending' ? 'p-new' : ''}`}>{co.status}</span>
                  <br /><span className="sm mute">{vs.length} vessels · {mgr?.full_name || 'No manager'} · registered {fmtD(co.created_at)}</span>
                </button>
                <div className="row">
                  {co.status !== 'Approved' && <button className="btn sm" onClick={() => setStatus(co.id, 'Approved')}>Approve</button>}
                  {co.status === 'Pending' && <button className="btn gh sm" onClick={() => setStatus(co.id, 'Rejected')}>Reject</button>}
                  {co.status === 'Approved' && <button className="btn gh sm" onClick={() => disable(co)}>Disable</button>}
                  {cases.some((c) => c.company_id === co.id)
                    ? <span className="sm mute" title="Companies with cases are kept for history and invoices. Use Disable.">Has cases</span>
                    : <button className="btn gh sm" style={{ color: 'var(--red)' }} onClick={() => remove(co)}>Delete</button>}
                </div>
              </div>
              {openCo === co.id && (
                <div style={{ marginTop: 10 }}>
                  <p className="sm" style={{ margin: '0 0 8px' }}>{co.billing_a1}, {co.billing_a2} · GSTIN {co.gstin || '–'} · {co.email} {co.phone}</p>
                  {vs.map((v) => {
                    const vc = cases.filter((c) => c.vessel_id === v.id);
                    const shown = vc.filter((c) => vf === 'all' || (vf === 'solved' ? isResolved(c) : !isResolved(c)));
                    return (
                      <div key={v.id} style={{ borderTop: '1px solid var(--line)', padding: '8px 0' }}>
                        <div className="row" style={{ justifyContent: 'space-between' }}>
                          <button className="btn gh sm" style={{ border: 0 }} onClick={() => setOpenV(openV === v.id ? null : v.id)}><b>{v.name}</b>&nbsp;IMO {v.imo} · {vc.filter((c) => !isResolved(c)).length} open / {vc.length} cases</button>
                          <span className="sm">Code <b>{v.join_code}</b> <button className="btn gh sm" onClick={() => transfer(v.id, v.name)}>Transfer</button></span>
                        </div>
                        {openV === v.id && <>
                          <div className="row" style={{ margin: '6px 0' }}>{(['open', 'solved', 'all'] as const).map((k) => <button key={k} className={`btn sm ${vf === k ? 'b2' : 'gh'}`} onClick={() => setVf(k)}>{k === 'open' ? 'Open' : k === 'solved' ? 'Solved' : 'All'}</button>)}</div>
                          {shown.map((c) => <div key={c.id} className="sm"><Link to={`/case/${c.no}`}>#{c.no}</Link> {c.status} · {c.category} · {c.equipment}</div>)}
                          {!shown.length && <p className="sm mute" style={{ margin: 0 }}>No cases.</p>}
                        </>}
                      </div>
                    );
                  })}
                  {!vs.length && <p className="sm mute">No vessels yet.</p>}
                </div>
              )}
            </div>
          );
        })}
        {!list.length && <Empty>No companies match.</Empty>}
      </div>
      <Pager total={list.length} page={pg} per={PER} set={setPage} />
    </>
  );
}
