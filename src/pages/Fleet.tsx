import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { useMe } from '../auth/AuthProvider';
import { Empty, toast } from '../components/ui';
import { db } from '../offline/db';
import { useCases, useProfiles, useVessels } from '../offline/hooks';
import { pullAll, rpc } from '../offline/sync';

/** Manager: add vessels by IMO, share join codes, see and remove crew. */
export function FleetPage() {
  const me = useMe();
  const vessels = useVessels().filter((v) => v.company_id === me.company_id);
  const crew = useProfiles().filter((p) => p.role === 'ship' && p.company_id === me.company_id);
  const contacts = useLiveQuery(() => db.contacts.toArray(), []) || [];
  const cases = useCases();
  const [busy, setBusy] = useState(false);
  if (me.role !== 'manager') return <Empty>Only company managers manage a fleet.</Empty>;

  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), form = e.currentTarget;
    const imo = String(f.get('imo')).trim();
    if (!/^\d{7}$/.test(imo)) return toast('IMO number has 7 digits');
    setBusy(true);
    const r = await rpc('add_vessel', { p_imo: imo, p_name: String(f.get('name')).trim(), p_flag: String(f.get('flag')).trim() }, 'Add vessel');
    setBusy(false);
    if (!r.ok) return toast(r.error);
    form.reset(); toast('Vessel added. Share its join code with the crew.');
  };
  const newCode = async (id: string) => { const r = await rpc('new_join_code', { p_vessel: id }, 'New code'); if (!r.ok) toast(r.error); else { toast('New code made. The old code no longer works.'); await pullAll(); } };
  const remove = async (id: string, name: string) => { if (!confirm(`Remove ${name} from the vessel?`)) return; const r = await rpc('remove_crew', { p_user: id }, 'Remove crew'); toast(r.ok ? 'Removed' : r.error); if (r.ok) await pullAll(); };

  return (
    <>
      <h1>Fleet and crew</h1>
      <form className="card" onSubmit={add} style={{ display: 'grid', gap: 10, margin: '12px 0' }}>
        <h3>Add a vessel</h3>
        <div className="grid2"><label>IMO number<input name="imo" inputMode="numeric" maxLength={7} required /></label><label>Vessel name<input name="name" required /></label><label>Flag<input name="flag" /></label></div>
        <button className="btn" disabled={busy}>Add vessel</button>
      </form>
      <div className="list">
        {vessels.map((v) => {
          const vc = crew.filter((p) => p.vessel_id === v.id);
          return (
            <div className="card" key={v.id}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div><h3>{v.name}</h3><span className="sm mute">IMO {v.imo}{v.flag ? ` · ${v.flag}` : ''} · {cases.filter((c) => c.vessel_id === v.id).length} cases</span></div>
                <div style={{ textAlign: 'end' }}><span className="sm mute">Join code</span><div style={{ font: "700 26px 'Barlow Condensed'", letterSpacing: 3 }}>{v.join_code}</div>
                  <button className="btn gh sm" onClick={() => newCode(v.id)}>New code</button></div>
              </div>
              <h4 style={{ margin: '10px 0 4px' }}>Crew ({vc.length})</h4>
              {vc.map((p) => { const ct = contacts.find((x) => x.id === p.id); return (
                <div key={p.id} className="row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--line)', padding: '6px 0' }}>
                  <span><b>{p.full_name}</b> · {p.title}<br /><span className="sm mute">{ct?.email} {ct?.phone}</span></span>
                  <button className="btn gh sm" onClick={() => remove(p.id, p.full_name)}>Remove</button>
                </div>); })}
              {!vc.length && <p className="sm mute" style={{ margin: 0 }}>No crew yet. Give them the join code above.</p>}
            </div>
          );
        })}
        {!vessels.length && <Empty>No vessels yet. Add your first vessel above.</Empty>}
      </div>
    </>
  );
}
