import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMe } from '../auth/AuthProvider';
import { Suggest } from '../components/Suggest';
import { toast } from '../components/ui';
import { CATEGORIES, EQUIPMENT_TYPES, guessEqType, type Category } from '../lib/constants';
import { uuid } from '../lib/format';
import { kindOf, shrinkImage } from '../lib/media';
import { db } from '../offline/db';
import { useVessels } from '../offline/hooks';
import { attachFile, rpc } from '../offline/sync';

interface Draft { id: string; blob: Blob; name: string; url: string }

export function NewCasePage() {
  const me = useMe();
  const nav = useNavigate();
  const { cat: catParam } = useParams();
  const vessels = useVessels();
  const [cat, setCat] = useState<Category>((CATEGORIES as readonly string[]).includes(catParam || '') ? (catParam as Category) : 'Technical');
  const [vessel, setVessel] = useState(me.vessel_id || '');
  const [equip, setEquip] = useState('');
  const [eqType, setEqType] = useState('');
  const [text, setText] = useState('');
  const [files, setFiles] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const cam = useRef<HTMLInputElement>(null), pick = useRef<HTMLInputElement>(null);

  useEffect(() => () => files.forEach((f) => URL.revokeObjectURL(f.url)), []); // eslint-disable-line
  if (me.role !== 'ship' && me.role !== 'manager') return <p>Only ship and company users raise cases.</p>;
  const myVessels = me.role === 'manager' ? vessels.filter((v) => v.company_id === me.company_id) : vessels.filter((v) => v.id === me.vessel_id);

  const add = async (list: FileList | null) => {
    for (const f of Array.from(list || [])) {
      const blob = await shrinkImage(f);
      setFiles((x) => [...x, { id: uuid(), blob, name: f.name || 'photo.jpg', url: URL.createObjectURL(blob) }]);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!vessel) return toast(me.role === 'manager' ? 'Choose the vessel' : 'Your account is not linked to a vessel');
    if (!equip.trim() || !text.trim()) return toast('Describe the equipment and the problem');
    setBusy(true);
    const id = uuid(), now = new Date().toISOString(), et = eqType || guessEqType(equip + ' ' + text);
    // show it at once, even with no signal
    await db.cases.put({ id, no: null, category: cat, equipment: equip.trim(), eq_type: et, description: text.trim(), status: 'New', vessel_id: vessel, company_id: me.company_id || '', vessel_ref: '', raised_by: me.id, raised_by_role: me.role, expert_id: null, quote: null, timer_total_ms: 0, timer_started_at: null, report: null, feedback_asked: false, feedback: null, created_at: now, updated_at: now, _pending: true });
    const res = await rpc('create_case', { p_id: id, p_category: cat, p_equipment: equip.trim(), p_eq_type: et, p_description: text.trim(), p_vessel: me.role === 'manager' ? vessel : null }, 'New case');
    if (!res.ok) { await db.cases.delete(id); setBusy(false); return toast(res.error); }
    for (const f of files) await attachFile(me, id, f.blob, f.name, kindOf(f.blob.type), '', '');
    toast('queued' in res ? 'No signal. Case saved on this device and will send automatically.' : 'Case sent to MarineFix Control');
    const c = await db.cases.get(id);
    nav(c?.no ? `/case/${c.no}` : '/cases');
  };

  return (
    <form className="card" onSubmit={submit} style={{ display: 'grid', gap: 14, maxWidth: 760 }}>
      <h1>Raise a query</h1>
      <div><b style={{ fontSize: 15 }}>Category</b>
        <div className="row" style={{ marginTop: 6 }}>
          {CATEGORIES.map((k) => (
            <label key={k} style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 600, border: '1.5px solid var(--line)', borderRadius: 10, padding: '0 12px', minHeight: 44 }}>
              <input type="radio" name="cat" checked={cat === k} onChange={() => setCat(k)} style={{ width: 'auto', minHeight: 0 }} />{k}
            </label>
          ))}
        </div>
      </div>
      {me.role === 'manager' && (
        <label>Vessel<select value={vessel} onChange={(e) => setVessel(e.target.value)} required>
          <option value="">Choose a vessel</option>{myVessels.map((v) => <option key={v.id} value={v.id}>{v.name} (IMO {v.imo})</option>)}
        </select></label>
      )}
      <div className="grid2">
        <label>Equipment<input value={equip} onChange={(e) => setEquip(e.target.value)} placeholder="e.g. Main engine, No. 2 generator" required /></label>
        <label>Equipment type<select value={eqType} onChange={(e) => setEqType(e.target.value)}><option value="">Detect automatically</option>{EQUIPMENT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
      </div>
      <label>What is the problem?
        <textarea value={text} onChange={(e) => setText(e.target.value)} required style={{ minHeight: 130 }} placeholder="Alarm, readings, what you have tried already" />
      </label>
      <Suggest value={text} cat={cat} onPick={setText} />
      <div>
        <b style={{ fontSize: 15 }}>Photos, videos and files</b>
        <div className="row" style={{ marginTop: 6 }}>
          <button type="button" className="btn b2" onClick={() => cam.current?.click()}>Take photo or video</button>
          <button type="button" className="btn gh" onClick={() => pick.current?.click()}>Upload a file</button>
        </div>
        <input ref={cam} type="file" accept="image/*,video/*" capture="environment" hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
        <input ref={pick} type="file" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
        {files.length > 0 && (
          <div className="row" style={{ marginTop: 10 }}>
            {files.map((f, i) => (
              <div className="att" key={f.id}>
                <span className="num">{i + 2}</span>
                {f.blob.type.startsWith('image/') ? <img src={f.url} alt={f.name} /> : <div className="fi">{f.name}</div>}
                <button type="button" className="btn gh sm" onClick={() => setFiles((x) => x.filter((y) => y.id !== f.id))}>Remove</button>
              </div>
            ))}
          </div>
        )}
        <p className="sm mute" style={{ margin: '6px 0 0' }}>The trouble report is attachment no. 1. Photos are reduced in size before sending.</p>
      </div>
      <div className="row"><button className="btn" disabled={busy}>Send to MarineFix Control</button><button type="button" className="btn gh" onClick={() => nav(-1)}>Cancel</button></div>
    </form>
  );
}
